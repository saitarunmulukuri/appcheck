from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.evidence import EvidenceImport, Transaction
from app.schemas.evidence import (
    CustodyEventResponse,
    EvidenceResponse,
    TransactionDetailResponse,
    TransactionMatchResponse,
    TransactionResponse,
)
from app.services import correlation_service, evidence_service

router = APIRouter(tags=["transactions"])


@router.get(
    "/{transaction_id}",
    response_model=TransactionDetailResponse,
    summary="Get a transaction with its evidence file and custody trail",
)
def read_transaction(
    transaction_id: int,
    db: Annotated[Session, Depends(get_db)],
) -> TransactionDetailResponse:
    """Return one transaction or 404 when the identifier is unknown."""
    transaction = db.get(Transaction, transaction_id)
    if transaction is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Transaction not found",
        )
    evidence = db.get(EvidenceImport, transaction.evidence_id)
    if evidence is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Evidence for this transaction no longer exists",
        )
    return TransactionDetailResponse(
        transaction=TransactionResponse.from_transaction(transaction),
        evidence=EvidenceResponse.from_import(evidence),
        custody=[
            CustodyEventResponse.from_event(event)
            for event in evidence_service.list_custody(db, evidence.id)
        ],
    )


@router.get(
    "/{transaction_id}/matches",
    response_model=list[TransactionMatchResponse],
    summary="List the cross-source matches for a transaction",
)
def read_matches(
    transaction_id: int,
    db: Annotated[Session, Depends(get_db)],
) -> list[TransactionMatchResponse]:
    """Return every linked transaction with its match type and confidence."""
    if db.get(Transaction, transaction_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Transaction not found",
        )
    return [
        TransactionMatchResponse(
            link_id=link.id,
            match_type=link.match_type,
            confidence=link.confidence,
            transaction=TransactionResponse.from_transaction(other),
        )
        for link, other in correlation_service.list_matches(db, transaction_id)
    ]
