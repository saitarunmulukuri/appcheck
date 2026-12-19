from collections.abc import Callable
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.scan import Scan
from app.models.scan_status import ScanStatus

ACTIVE_STATUSES = (
    ScanStatus.QUEUED.value,
    ScanStatus.VALIDATING.value,
    ScanStatus.SCANNING.value,
    ScanStatus.PROCESSING_FINDINGS.value,
)
STUCK_ERROR = "The scan worker stopped before finishing"


def reconcile_stuck_scans(
    session_factory: Callable[[], Session],
    live_job_ids: set[str],
) -> list[str]:
    """Mark active scans without a live RQ job as Failed; return their ids."""
    reconciled: list[str] = []
    with session_factory() as session:
        scans = session.scalars(select(Scan).where(Scan.status.in_(ACTIVE_STATUSES))).all()
        for scan in scans:
            if scan.id in live_job_ids:
                continue
            scan.status = ScanStatus.FAILED.value
            scan.error = STUCK_ERROR
            scan.updated_at = datetime.now(UTC)
            reconciled.append(scan.id)
        session.commit()
    return reconciled
