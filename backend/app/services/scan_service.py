from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.scan import Scan
from app.models.scan_status import ScanStatus


@dataclass
class DuplicateScanError(Exception):
    """Raised when an active or completed scan already exists for an APK."""

    scan: Scan


def _utcnow() -> datetime:
    return datetime.now(UTC)


def create_scan(
    session: Session,
    *,
    sha256: str,
    filename: str,
    size_bytes: int,
) -> Scan:
    """Create a queued scan, or reject a duplicate of a live/completed one."""
    existing = session.scalars(
        select(Scan).where(Scan.sha256 == sha256).order_by(Scan.created_at.desc())
    ).first()
    if existing is not None and existing.status != ScanStatus.FAILED.value:
        raise DuplicateScanError(scan=existing)

    now = _utcnow()
    scan = Scan(
        id=str(uuid4()),
        sha256=sha256,
        filename=filename,
        size_bytes=size_bytes,
        status=ScanStatus.QUEUED.value,
        created_at=now,
        updated_at=now,
    )
    session.add(scan)
    session.commit()
    session.refresh(scan)
    return scan


def get_scan(session: Session, scan_id: str) -> Scan | None:
    """Look up a scan by its PayShield identifier."""
    return session.get(Scan, scan_id)
