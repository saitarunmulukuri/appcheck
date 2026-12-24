import gc
import json
import queue
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.models.scan import Scan
from app.models.scan_engine import ScanEngineExecution
from app.models.scan_status import ScanStatus
from app.scanners.base import EngineStatus, ScannerAdapter, ScannerResult
from app.services.findings_service import persist_multi_engine_results


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _apply_engine_result(row: ScanEngineExecution, res: ScannerResult) -> None:
    row.engine_version = res.engine_version or row.engine_version
    row.status = res.status.value
    row.started_at = res.started_at or row.started_at
    row.completed_at = res.completed_at or _utcnow()
    row.duration_ms = res.duration_ms
    row.finding_count = len(res.findings)
    row.error_message = "; ".join(res.errors)[:2000] if res.errors else None
    row.warnings_json = json.dumps(res.warnings) if res.warnings else None
    row.metadata_json = json.dumps(res.metadata, default=str) if res.metadata else None


def _execute_one(adapter: ScannerAdapter, apk_path: Path) -> ScannerResult:
    started_at = _utcnow()
    try:
        return adapter.scan_apk(apk_path)
    except Exception as exc:
        completed_at = _utcnow()
        return ScannerResult(
            engine=adapter.engine_name,
            engine_version=getattr(adapter, "engine_version", None),
            status=EngineStatus.FAILED,
            started_at=started_at,
            completed_at=completed_at,
            duration_ms=int((completed_at - started_at).total_seconds() * 1000),
            errors=[f"{type(exc).__name__}: {exc}"],
        )


def _pick_metadata(results: list[ScannerResult]) -> dict[str, Any]:
    """Merge metadata preferring MobSF then Androguard for identity fields."""
    by_engine = {
        res.engine: res.metadata for res in results if res.status == EngineStatus.COMPLETED
    }
    merged: dict[str, Any] = {}
    for key in ("application_name", "package_name", "version_name", "version_code"):
        for engine_name in ("mobsf", "androguard", "quark"):
            val = by_engine.get(engine_name, {}).get(key)
            if val not in (None, ""):
                merged[key] = val
                break
    return merged


def run_three_engine_scan(
    session: Session,
    scan: Scan,
    apk_path: Path,
    scanners: list[ScannerAdapter],
    *,
    reports_dir: Path,
) -> list[ScannerResult]:
    """Execute independent analysis engines, normalise findings, and update scan state."""
    now = _utcnow()
    session.execute(delete(ScanEngineExecution).where(ScanEngineExecution.scan_id == scan.id))
    engine_rows: dict[str, ScanEngineExecution] = {}
    for scanner in scanners:
        row = ScanEngineExecution(
            scan_id=scan.id,
            engine_name=scanner.engine_name,
            engine_version=getattr(scanner, "engine_version", None),
            status=EngineStatus.RUNNING.value,
            started_at=now,
            finding_count=0,
        )
        session.add(row)
        engine_rows[scanner.engine_name] = row
    session.commit()

    results_by_engine: dict[str, ScannerResult] = {}

    def persist_result(res: ScannerResult) -> None:
        results_by_engine[res.engine] = res
        _apply_engine_result(engine_rows[res.engine], res)
        session.commit()

    # Run remote engines (MobSF) concurrently with local engines, while running
    # memory-heavy local engines (Androguard, Quark) sequentially with gc.collect()
    # between them. A queue lets the main thread commit each engine row immediately
    # as it finishes (even while another engine is still running) with thread-safe DB access.
    remote_scanners = [s for s in scanners if s.engine_name == "mobsf"]
    local_scanners = [s for s in scanners if s.engine_name != "mobsf"]

    def run_remote(scanner: ScannerAdapter, out_q: queue.Queue[ScannerResult]) -> None:
        out_q.put(_execute_one(scanner, apk_path))

    def run_local_sequential(
        items: list[ScannerAdapter], out_q: queue.Queue[ScannerResult]
    ) -> None:
        for scanner in items:
            out_q.put(_execute_one(scanner, apk_path))
            gc.collect()

    worker_groups = len(remote_scanners) + (1 if local_scanners else 0)
    if worker_groups > 0:
        out_q: queue.Queue[ScannerResult] = queue.Queue()
        with ThreadPoolExecutor(max_workers=worker_groups) as pool:
            for scanner in remote_scanners:
                pool.submit(run_remote, scanner, out_q)
            if local_scanners:
                pool.submit(run_local_sequential, local_scanners, out_q)
            for _ in range(len(scanners)):
                persist_result(out_q.get())

    ordered_results = [results_by_engine[s.engine_name] for s in scanners]

    scan.status = ScanStatus.PROCESSING_FINDINGS.value
    scan.updated_at = _utcnow()
    session.commit()

    identity = _pick_metadata(ordered_results)
    if identity.get("application_name"):
        scan.application_name = str(identity["application_name"])[:255]
    if identity.get("package_name"):
        scan.package_name = str(identity["package_name"])[:255]
    if identity.get("version_name"):
        scan.version_name = str(identity["version_name"])[:64]
    if identity.get("version_code") is not None:
        scan.version_code = int(identity["version_code"])

    finding_count, perm_count, rel_count = persist_multi_engine_results(
        session, scan, ordered_results
    )

    completed_engines = [r for r in ordered_results if r.status == EngineStatus.COMPLETED]
    if completed_engines:
        reports_dir.mkdir(parents=True, exist_ok=True)
        mobsf_res = next(
            (r for r in completed_engines if r.engine == "mobsf" and r.raw_report),
            None,
        )
        if mobsf_res is not None:
            (reports_dir / f"{scan.id}.json").write_text(mobsf_res.raw_report, encoding="utf-8")
        else:
            multi_report = {
                "appcheck_report_version": 2,
                "scan_id": scan.id,
                "application_name": scan.application_name,
                "package_name": scan.package_name,
                "version_name": scan.version_name,
                "version_code": scan.version_code,
                "finding_count": finding_count,
                "permission_count": perm_count,
                "relationship_count": rel_count,
                "engines": [
                    {
                        "engine": r.engine,
                        "version": r.engine_version,
                        "status": r.status.value,
                        "duration_ms": r.duration_ms,
                        "finding_count": len(r.findings),
                        "errors": r.errors,
                        "warnings": r.warnings,
                        "metadata": r.metadata,
                    }
                    for r in ordered_results
                ],
            }
            (reports_dir / f"{scan.id}.json").write_text(
                json.dumps(multi_report, indent=2, default=str),
                encoding="utf-8",
            )

    if len(completed_engines) == len(scanners) and len(scanners) > 0:
        scan.status = ScanStatus.COMPLETED.value
        scan.error = None
    elif len(completed_engines) > 0:
        scan.status = ScanStatus.PARTIAL.value
        scan.error = None
    else:
        scan.status = ScanStatus.FAILED.value
        failures = [f"{r.engine}: {'; '.join(r.errors) or r.status.value}" for r in ordered_results]
        scan.error = ("All analysis engines failed (" + " | ".join(failures) + ")")[:1000]

    scan.updated_at = _utcnow()
    session.commit()
    return ordered_results
