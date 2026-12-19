from datetime import UTC, datetime
from pathlib import Path
from typing import BinaryIO
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.evidence import CustodyEvent, EvidenceImport
from app.services import storage

SUPPORTED_EXTENSIONS = (".csv",)
ACTOR = "local-user"


class EvidenceValidationError(Exception):
    def __init__(self, detail: str, status_code: int = 422) -> None:
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


class DuplicateEvidenceError(Exception):
    def __init__(self, evidence: EvidenceImport) -> None:
        self.evidence = evidence


def _utcnow() -> datetime:
    return datetime.now(UTC)


def add_custody(
    session: Session,
    evidence_id: str,
    action: str,
    detail: str | None = None,
) -> CustodyEvent:
    """Append one chain-of-custody event."""
    event = CustodyEvent(
        evidence_id=evidence_id,
        action=action,
        actor=ACTOR,
        detail=detail,
        created_at=_utcnow(),
    )
    session.add(event)
    session.commit()
    session.refresh(event)
    return event


def validate_filename(filename: str | None) -> str:
    if not filename:
        raise EvidenceValidationError("A filename is required")
    if "/" in filename or "\\" in filename or ".." in filename:
        raise EvidenceValidationError("Path traversal is not allowed in the filename")
    if not filename.lower().endswith(SUPPORTED_EXTENSIONS):
        raise EvidenceValidationError(
            "Only CSV statements are supported in this phase",
            status_code=415,
        )
    return filename


def create_import(
    session: Session,
    settings: Settings,
    filename: str | None,
    stream: BinaryIO,
) -> EvidenceImport:
    """Store the statement, hash it and record the import in the custody log."""
    safe_name = validate_filename(filename)
    pending = storage.save_to_temp(
        stream,
        max_size_bytes=settings.max_apk_size_bytes,
        temp_dir=Path(settings.evidence_dir),
    )
    try:
        existing = session.scalar(
            select(EvidenceImport).where(EvidenceImport.sha256 == pending.sha256)
        )
        if existing is not None:
            raise DuplicateEvidenceError(existing)
        storage.store(pending, Path(settings.evidence_dir), suffix=".csv")
        now = _utcnow()
        evidence = EvidenceImport(
            id=str(uuid4()),
            sha256=pending.sha256,
            original_filename=safe_name,
            content_type="csv",
            size_bytes=pending.size_bytes,
            status="Queued",
            created_at=now,
            updated_at=now,
        )
        session.add(evidence)
        session.commit()
        add_custody(
            session,
            evidence.id,
            "imported",
            f"sha256={evidence.sha256[:16]}... size={evidence.size_bytes} file={safe_name}",
        )
        session.refresh(evidence)
        return evidence
    finally:
        storage.discard(pending)


def get_import(session: Session, evidence_id: str) -> EvidenceImport | None:
    return session.get(EvidenceImport, evidence_id)


def list_custody(session: Session, evidence_id: str) -> list[CustodyEvent]:
    return list(
        session.scalars(
            select(CustodyEvent)
            .where(CustodyEvent.evidence_id == evidence_id)
            .order_by(CustodyEvent.id)
        ).all()
    )
