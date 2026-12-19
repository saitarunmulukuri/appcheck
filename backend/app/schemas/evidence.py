from datetime import date, datetime, time

from pydantic import BaseModel

from app.models.evidence import CustodyEvent, EvidenceImport, Transaction


class EvidenceResponse(BaseModel):
    id: str
    sha256: str
    original_filename: str
    content_type: str
    size_bytes: int
    status: str
    error: str | None
    row_count: int | None
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_import(cls, evidence: EvidenceImport) -> "EvidenceResponse":
        return cls(
            id=evidence.id,
            sha256=evidence.sha256,
            original_filename=evidence.original_filename,
            content_type=evidence.content_type,
            size_bytes=evidence.size_bytes,
            status=evidence.status,
            error=evidence.error,
            row_count=evidence.row_count,
            created_at=evidence.created_at,
            updated_at=evidence.updated_at,
        )


class EvidenceListResponse(BaseModel):
    items: list[EvidenceResponse]
    total: int
    page: int
    page_size: int


class CustodyEventResponse(BaseModel):
    id: int
    action: str
    actor: str
    detail: str | None
    created_at: datetime

    @classmethod
    def from_event(cls, event: CustodyEvent) -> "CustodyEventResponse":
        return cls(
            id=event.id,
            action=event.action,
            actor=event.actor,
            detail=event.detail,
            created_at=event.created_at,
        )


class TransactionResponse(BaseModel):
    id: int
    occurred_date: date
    occurred_time: time | None
    source_app: str
    counterparty: str
    direction: str
    amount_minor: int
    currency: str
    upi_reference: str | None
    status_text: str | None
    row_number: int
    parse_confidence: str
    transaction_id: str | None
    verification_status: str
    evidence_source: str

    @classmethod
    def from_transaction(cls, transaction: Transaction) -> "TransactionResponse":
        return cls(
            id=transaction.id,
            occurred_date=transaction.occurred_date,
            occurred_time=transaction.occurred_time,
            source_app=transaction.source_app,
            counterparty=transaction.counterparty,
            direction=transaction.direction,
            amount_minor=transaction.amount_minor,
            currency=transaction.currency,
            upi_reference=transaction.upi_reference,
            status_text=transaction.status_text,
            row_number=transaction.row_number,
            parse_confidence=transaction.parse_confidence,
            transaction_id=transaction.transaction_id,
            verification_status=transaction.verification_status,
            evidence_source=transaction.evidence_source,
        )


class TransactionDetailResponse(BaseModel):
    """A transaction with its evidence file and custody trail."""

    transaction: TransactionResponse
    evidence: EvidenceResponse
    custody: list[CustodyEventResponse]


class TransactionListResponse(BaseModel):
    items: list[TransactionResponse]
    total: int
    page: int
    page_size: int


class TransactionMatchResponse(BaseModel):
    link_id: int
    match_type: str
    confidence: str
    transaction: TransactionResponse


class CorrelateResponse(BaseModel):
    links_created: int
