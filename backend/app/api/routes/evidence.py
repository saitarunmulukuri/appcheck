from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status
from fastapi.responses import HTMLResponse, JSONResponse
from redis.exceptions import RedisError
from rq import Queue
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.database.session import get_db
from app.models.evidence import EvidenceImport, Transaction
from app.models.fraud import FraudFlag, RuleSetting
from app.reports.forensic_report import render_evidence_report
from app.schemas.evidence import (
    CorrelateResponse,
    CustodyEventResponse,
    EvidenceListResponse,
    EvidenceResponse,
    TransactionListResponse,
    TransactionResponse,
)
from app.schemas.fraud import FraudFlagResponse
from app.services import correlation_service, evidence_service
from app.services.evidence_analysis import build_evidence_report
from app.services.evidence_service import DuplicateEvidenceError, EvidenceValidationError
from app.services.fraud_rules import evaluate_rules
from app.workers.evidence_worker import parse_evidence
from app.workers.queue import get_queue

router = APIRouter(tags=["evidence"])

PARSE_JOB_TIMEOUT_SECONDS = 1800


@router.post(
    "",
    response_model=EvidenceResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Import a CSV transaction statement",
)
def import_evidence(
    file: Annotated[UploadFile, File()],
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    queue: Annotated[Queue, Depends(get_queue)],
) -> EvidenceResponse:
    """Store the statement with its SHA-256 and custody entry, then queue parsing."""
    try:
        evidence = evidence_service.create_import(db, settings, file.filename, file.file)
    except EvidenceValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    except DuplicateEvidenceError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "message": "This statement was already imported",
                "evidence_id": exc.evidence.id,
            },
        ) from exc

    if settings.sync_fallback:
        # No background worker in this environment: process inline. A failure is
        # recorded on the import row (status Failed with its error) by the worker
        # function itself, so the request still returns the honest record.
        try:
            parse_evidence(evidence.id)
        except Exception:
            pass
        db.refresh(evidence)
        return EvidenceResponse.from_import(evidence)

    try:
        queue.enqueue(
            parse_evidence,
            evidence.id,
            job_id=evidence.id,
            job_timeout=PARSE_JOB_TIMEOUT_SECONDS,
        )
    except (RedisError, OSError) as exc:
        evidence.status = "Failed"
        evidence.error = "The statement could not be queued"
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The scan queue is unavailable",
        ) from exc

    return EvidenceResponse.from_import(evidence)


@router.get("", response_model=EvidenceListResponse, summary="List imported statements")
def list_evidence(
    db: Annotated[Session, Depends(get_db)],
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> EvidenceListResponse:
    """Return one page of imports, newest first."""
    total = db.scalar(select(func.count()).select_from(EvidenceImport)) or 0
    items = db.scalars(
        select(EvidenceImport)
        .order_by(EvidenceImport.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return EvidenceListResponse(
        items=[EvidenceResponse.from_import(item) for item in items],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/{evidence_id}", response_model=EvidenceResponse, summary="Get an import")
def read_evidence(
    evidence_id: str,
    db: Annotated[Session, Depends(get_db)],
) -> EvidenceResponse:
    evidence = evidence_service.get_import(db, evidence_id)
    if evidence is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence not found")
    return EvidenceResponse.from_import(evidence)


@router.get(
    "/{evidence_id}/custody",
    response_model=list[CustodyEventResponse],
    summary="Chain-of-custody log for an import",
)
def read_custody(
    evidence_id: str,
    db: Annotated[Session, Depends(get_db)],
) -> list[CustodyEventResponse]:
    """Return the custody trail; it stays readable after an import is deleted."""
    events = evidence_service.list_custody(db, evidence_id)
    if evidence_service.get_import(db, evidence_id) is None and not events:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence not found")
    return [CustodyEventResponse.from_event(event) for event in events]


@router.delete(
    "/{evidence_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete an import and its transactions (custody is kept)",
)
def delete_evidence(
    evidence_id: str,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> Response:
    """Remove the import, its transactions and stored file; custody stays."""
    evidence = evidence_service.get_import(db, evidence_id)
    if evidence is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence not found")
    sha256 = evidence.sha256
    db.execute(delete(Transaction).where(Transaction.evidence_id == evidence_id))
    evidence_service.add_custody(
        db,
        evidence_id,
        "deleted",
        "transactions and stored statement removed; custody history kept",
    )
    db.delete(evidence)
    db.commit()
    (Path(settings.evidence_dir) / f"{sha256}.csv").unlink(missing_ok=True)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{evidence_id}/correlate",
    response_model=CorrelateResponse,
    summary="Correlate an import's transactions with other sources",
)
def correlate_evidence(
    evidence_id: str,
    db: Annotated[Session, Depends(get_db)],
) -> CorrelateResponse:
    """Link matching transactions across sources; safe to re-run."""
    if evidence_service.get_import(db, evidence_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence not found")
    created = correlation_service.correlate_transactions(db, evidence_id=evidence_id)
    # Re-evaluate indicator rules so the UI can truthfully say indicators were refreshed.
    evaluate_rules(db, evidence_id)
    return CorrelateResponse(links_created=created)


@router.get(
    "/{evidence_id}/flags",
    response_model=list[FraudFlagResponse],
    summary="Fraud indicator flags for an import (for review, not accusations)",
)
def read_flags(
    evidence_id: str,
    db: Annotated[Session, Depends(get_db)],
) -> list[FraudFlagResponse]:
    """Return each flag with its rule's stored recommendation and evidence."""
    if evidence_service.get_import(db, evidence_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence not found")
    rows = db.execute(
        select(FraudFlag, RuleSetting, Transaction)
        .join(RuleSetting, FraudFlag.rule_id == RuleSetting.rule_id)
        .join(Transaction, FraudFlag.transaction_id == Transaction.id)
        .where(Transaction.evidence_id == evidence_id)
        .order_by(FraudFlag.id)
    ).all()
    return [
        FraudFlagResponse(
            id=flag.id,
            rule_id=flag.rule_id,
            rule_title=setting.title,
            recommendation=setting.recommendation,
            confidence=flag.confidence,
            evidence=flag.evidence,
            status=flag.status,
            transaction=TransactionResponse.from_transaction(transaction),
        )
        for flag, setting, transaction in rows
    ]


@router.get(
    "/{evidence_id}/report.json",
    summary="Forensic report data as JSON",
)
def read_report_json(
    evidence_id: str,
    db: Annotated[Session, Depends(get_db)],
) -> JSONResponse:
    """Return the full forensic report data, or 409 if the import is not complete."""
    report = build_evidence_report(db, evidence_id)
    if report is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence not found")
    if report["evidence"]["status"] != "Completed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The report requires a completed import",
        )
    return JSONResponse(content=report)


@router.get(
    "/{evidence_id}/report",
    response_class=HTMLResponse,
    summary="Print-friendly forensic report",
)
def read_report(
    evidence_id: str,
    db: Annotated[Session, Depends(get_db)],
) -> HTMLResponse:
    """Return the forensic report as a self-contained printable page."""
    evidence = evidence_service.get_import(db, evidence_id)
    if evidence is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence not found")
    if evidence.status != "Completed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The report requires a completed import",
        )
    report = build_evidence_report(db, evidence_id)
    if report is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence not found")
    transactions = [
        TransactionResponse.from_transaction(item)
        for item in db.scalars(
            select(Transaction)
            .where(Transaction.evidence_id == evidence_id)
            .order_by(Transaction.occurred_date, Transaction.row_number)
        ).all()
    ]
    html = render_evidence_report(
        report,
        transactions,
        EvidenceResponse.from_import(evidence),
    )
    return HTMLResponse(content=html)


@router.get(
    "/{evidence_id}/transactions",
    response_model=TransactionListResponse,
    summary="List parsed transactions with filters",
)
def read_transactions(
    evidence_id: str,
    db: Annotated[Session, Depends(get_db)],
    direction: Annotated[str | None, Query(pattern="^(debit|credit)$")] = None,
    counterparty: Annotated[str | None, Query(max_length=100)] = None,
    min_amount: Annotated[int | None, Query(ge=0, description="Minimum amount in paise")] = None,
    max_amount: Annotated[int | None, Query(ge=0, description="Maximum amount in paise")] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=200)] = 20,
) -> TransactionListResponse:
    """Return one page of transactions, oldest first."""
    if evidence_service.get_import(db, evidence_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence not found")

    query = select(Transaction).where(Transaction.evidence_id == evidence_id)
    count_query = (
        select(func.count()).select_from(Transaction).where(Transaction.evidence_id == evidence_id)
    )
    if direction is not None:
        query = query.where(Transaction.direction == direction)
        count_query = count_query.where(Transaction.direction == direction)
    if counterparty:
        pattern = f"%{counterparty.lower()}%"
        query = query.where(func.lower(Transaction.counterparty).like(pattern))
        count_query = count_query.where(func.lower(Transaction.counterparty).like(pattern))
    if min_amount is not None:
        query = query.where(Transaction.amount_minor >= min_amount)
        count_query = count_query.where(Transaction.amount_minor >= min_amount)
    if max_amount is not None:
        query = query.where(Transaction.amount_minor <= max_amount)
        count_query = count_query.where(Transaction.amount_minor <= max_amount)

    total = db.scalar(count_query) or 0
    items = db.scalars(
        query.order_by(Transaction.occurred_date, Transaction.row_number)
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return TransactionListResponse(
        items=[TransactionResponse.from_transaction(item) for item in items],
        total=total,
        page=page,
        page_size=page_size,
    )
