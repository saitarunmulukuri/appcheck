import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from quark import __version__ as QUARK_VERSION

from app.scanners.base import EngineStatus, ScannerResult
from app.scanners.quark.normaliser import normalise_quark_report
from app.scanners.quark.rule_analyser import (
    QuarkExecutionError,
    count_rule_files,
    resolve_rules_dir,
    run_quark_subprocess,
)


class QuarkScannerAdapter:
    """Quark Engine implementation of the ScannerAdapter interface."""

    engine_name = "quark"
    engine_version: str = QUARK_VERSION

    def __init__(self, rules_dir: str = "", *, timeout_seconds: int = 300) -> None:
        self._configured_rules_dir = rules_dir
        self._timeout_seconds = timeout_seconds

    def is_available(self) -> bool:
        """Return True when Quark Engine and its rule dataset directory are present."""
        return resolve_rules_dir(self._configured_rules_dir) is not None

    def scan_apk(self, apk_path: Path) -> ScannerResult:
        """Run Quark Engine behavior rule analysis on an APK file."""
        started_at = datetime.now(UTC)
        t0 = time.monotonic()

        rules_dir = resolve_rules_dir(self._configured_rules_dir)
        if rules_dir is None:
            completed_at = datetime.now(UTC)
            return ScannerResult(
                engine=self.engine_name,
                engine_version=self.engine_version,
                status=EngineStatus.UNAVAILABLE,
                started_at=started_at,
                completed_at=completed_at,
                duration_ms=int((time.monotonic() - t0) * 1000),
                errors=[
                    "Quark Engine rule dataset is unavailable. "
                    "Run freshquark or set QUARK_RULES_DIR."
                ],
            )

        if not apk_path.is_file():
            completed_at = datetime.now(UTC)
            return ScannerResult(
                engine=self.engine_name,
                engine_version=self.engine_version,
                status=EngineStatus.FAILED,
                started_at=started_at,
                completed_at=completed_at,
                duration_ms=int((time.monotonic() - t0) * 1000),
                errors=[f"APK file not found: {apk_path.name}"],
            )

        try:
            output = run_quark_subprocess(
                apk_path,
                rules_dir,
                timeout_seconds=self._timeout_seconds,
            )
        except QuarkExecutionError as exc:
            completed_at = datetime.now(UTC)
            return ScannerResult(
                engine=self.engine_name,
                engine_version=self.engine_version,
                status=EngineStatus.FAILED,
                started_at=started_at,
                completed_at=completed_at,
                duration_ms=int((time.monotonic() - t0) * 1000),
                errors=[str(exc)],
            )

        findings = normalise_quark_report(output.report_json)
        data: dict[str, Any] = output.report_data
        completed_at = datetime.now(UTC)
        metadata: dict[str, Any] = {
            "rules_dir": str(rules_dir),
            "rule_count": data.get("rule_count") or count_rule_files(rules_dir),
            "skipped_rules": data.get("skipped_rules", 0),
            "quark_threat_level": data.get("threat_level"),
            "quark_total_score": data.get("total_score"),
        }
        return ScannerResult(
            engine=self.engine_name,
            engine_version=str(data.get("quark_version") or self.engine_version),
            status=EngineStatus.COMPLETED,
            started_at=started_at,
            completed_at=completed_at,
            duration_ms=int((time.monotonic() - t0) * 1000),
            raw_report=output.report_json,
            findings=findings,
            warnings=output.warnings,
            metadata=metadata,
        )
