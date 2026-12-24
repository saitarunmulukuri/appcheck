from collections.abc import Callable
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.scan import Scan
from app.models.scan_engine import ScanEngineExecution
from app.models.scan_status import ScanStatus
from app.scanners.base import EngineStatus

ACTIVE_STATUSES = (
    ScanStatus.QUEUED.value,
    ScanStatus.VALIDATING.value,
    ScanStatus.SCANNING.value,
    ScanStatus.PROCESSING_FINDINGS.value,
)
ACTIVE_ENGINE_STATUSES = (
    EngineStatus.PENDING.value,
    EngineStatus.RUNNING.value,
)
STUCK_ERROR = "The scan worker stopped before finishing"


def _fail_scan_and_engines(session: Session, scan: Scan, reason: str, now: datetime) -> None:
    scan.status = ScanStatus.FAILED.value
    scan.error = reason[:1000]
    scan.updated_at = now
    engines = session.scalars(
        select(ScanEngineExecution).where(
            ScanEngineExecution.scan_id == scan.id,
            ScanEngineExecution.status.in_(ACTIVE_ENGINE_STATUSES),
        )
    ).all()
    for engine in engines:
        engine.status = EngineStatus.FAILED.value
        engine.completed_at = now
        engine.error_message = reason[:2000]


def mark_scan_failed_if_active(
    session_factory: Callable[[], Session],
    scan_id: str,
    reason: str = STUCK_ERROR,
) -> bool:
    """Mark one active scan and its running engines as Failed (e.g. worker killed)."""
    now = datetime.now(UTC)
    with session_factory() as session:
        scan = session.get(Scan, scan_id)
        if scan is None or scan.status not in ACTIVE_STATUSES:
            return False
        _fail_scan_and_engines(session, scan, reason, now)
        session.commit()
    return True


def reconcile_stuck_scans(
    session_factory: Callable[[], Session],
    live_job_ids: set[str],
) -> list[str]:
    """Mark active scans without a live RQ job as Failed; return their ids."""
    reconciled: list[str] = []
    now = datetime.now(UTC)
    with session_factory() as session:
        scans = session.scalars(select(Scan).where(Scan.status.in_(ACTIVE_STATUSES))).all()
        for scan in scans:
            if scan.id in live_job_ids:
                continue
            _fail_scan_and_engines(session, scan, STUCK_ERROR, now)
            reconciled.append(scan.id)
        session.commit()
    return reconciled
