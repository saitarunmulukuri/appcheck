from datetime import datetime, time, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.correlation import TransactionLink
from app.models.evidence import Transaction

# Amount-only matches are only "possible" inside this window.
MATCH_WINDOW = timedelta(hours=24)

EXACT_REFERENCE = "exact_reference"
POSSIBLE_AMOUNT = "possible_amount"


def _occurred_at(transaction: Transaction) -> datetime:
    return datetime.combine(transaction.occurred_date, transaction.occurred_time or time(0, 0))


def _classify(left: Transaction, right: Transaction) -> tuple[str, str] | None:
    """Return (match_type, confidence) or None.

    Only an identical non-empty reference is an exact match. Amount+time
    matches are always "possible", never certain.
    """
    if left.upi_reference and right.upi_reference and left.upi_reference == right.upi_reference:
        return EXACT_REFERENCE, "High"
    if left.amount_minor == right.amount_minor and left.currency == right.currency:
        if abs(_occurred_at(left) - _occurred_at(right)) <= MATCH_WINDOW:
            return POSSIBLE_AMOUNT, "Medium"
    return None


def correlate_transactions(session: Session, *, evidence_id: str | None = None) -> int:
    """Link matching transactions across different evidence sources.

    With ``evidence_id`` only pairs involving that import are considered.
    Re-running is idempotent. Returns the number of new links.
    """
    transactions = session.scalars(select(Transaction).order_by(Transaction.id)).all()
    focus: set[int] | None = None
    if evidence_id is not None:
        focus = {t.id for t in transactions if t.evidence_id == evidence_id}

    existing: set[tuple[int, int]] = {
        (link.left_id, link.right_id) for link in session.scalars(select(TransactionLink)).all()
    }

    created = 0
    now = datetime.now()
    for index, left in enumerate(transactions):
        for right in transactions[index + 1 :]:
            if left.evidence_id == right.evidence_id:
                continue
            if focus is not None and left.id not in focus and right.id not in focus:
                continue
            pair = (min(left.id, right.id), max(left.id, right.id))
            if pair in existing:
                continue
            match = _classify(left, right)
            if match is None:
                continue
            match_type, confidence = match
            session.add(
                TransactionLink(
                    left_id=pair[0],
                    right_id=pair[1],
                    match_type=match_type,
                    confidence=confidence,
                    created_at=now,
                )
            )
            existing.add(pair)
            created += 1
    session.commit()
    return created


def list_matches(
    session: Session, transaction_id: int
) -> list[tuple[TransactionLink, Transaction]]:
    """Return every link for a transaction with the other transaction."""
    links = session.scalars(
        select(TransactionLink).where(
            (TransactionLink.left_id == transaction_id)
            | (TransactionLink.right_id == transaction_id)
        )
    ).all()
    results: list[tuple[TransactionLink, Transaction]] = []
    for link in links:
        other_id = link.right_id if link.left_id == transaction_id else link.left_id
        other = session.get(Transaction, other_id)
        if other is not None:
            results.append((link, other))
    return results
