from collections import defaultdict
from datetime import UTC, datetime, time, timedelta

from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session

from app.models.correlation import TransactionLink
from app.models.evidence import Transaction
from app.models.fraud import FraudFlag, RuleSetting

FREQUENCY_LIMIT = 5
FREQUENCY_WINDOW = timedelta(minutes=10)
SUCCESS_WORDS = ("success", "completed", "paid", "sent")
FAILED_WORDS = ("fail", "declined", "cancelled", "canceled", "rejected")


def _occurred_at(transaction: Transaction) -> datetime:
    return datetime.combine(transaction.occurred_date, transaction.occurred_time or time(0, 0))


def _contains(value: str | None, words: tuple[str, ...]) -> bool:
    text = (value or "").lower()
    return any(word in text for word in words)


def evaluate_rules(session: Session, evidence_id: str) -> int:
    """Create indicator flags for one import; idempotent per import.

    Flags are cleared and rebuilt from the current data, so re-running never
    duplicates them (dismissals reset on re-analysis - documented).
    """
    settings_by_id = {
        setting.rule_id: setting for setting in session.scalars(select(RuleSetting)).all()
    }
    transactions = session.scalars(
        select(Transaction).where(Transaction.evidence_id == evidence_id)
    ).all()
    ids = [transaction.id for transaction in transactions]
    if not ids:
        return 0

    session.execute(delete(FraudFlag).where(FraudFlag.transaction_id.in_(ids)))
    now = datetime.now(UTC)
    created = 0

    def add_flag(rule_id: str, transaction_id: int, evidence: str, confidence: str) -> None:
        nonlocal created
        setting = settings_by_id.get(rule_id)
        if setting is None or not setting.enabled:
            return
        session.add(
            FraudFlag(
                rule_id=rule_id,
                transaction_id=transaction_id,
                evidence=evidence,
                confidence=confidence,
                status="open",
                created_at=now,
            )
        )
        created += 1

    # 1. Duplicate reference within this import.
    by_reference: dict[str, list[Transaction]] = defaultdict(list)
    for transaction in transactions:
        if transaction.upi_reference:
            by_reference[transaction.upi_reference].append(transaction)
    for reference, group in by_reference.items():
        if len(group) < 2:
            continue
        rows = ", ".join(str(item.row_number) for item in group)
        for item in group:
            add_flag(
                "duplicate_reference",
                item.id,
                f"Reference {reference} appears {len(group)} times (rows {rows})",
                "High",
            )

    # Links involving these transactions (exact reference or possible amount).
    links = session.scalars(
        select(TransactionLink).where(
            or_(TransactionLink.left_id.in_(ids), TransactionLink.right_id.in_(ids))
        )
    ).all()
    linked_ids: set[int] = set()
    for link in links:
        linked_ids.update((link.left_id, link.right_id))
        if link.match_type != "exact_reference":
            continue
        left = session.get(Transaction, link.left_id)
        right = session.get(Transaction, link.right_id)
        if left is None or right is None:
            continue
        for current, other in ((left, right), (right, left)):
            if current.id not in ids:
                continue
            # 2. Amount mismatch between records sharing a reference.
            if current.amount_minor != other.amount_minor:
                add_flag(
                    "amount_mismatch",
                    current.id,
                    f"Reference {current.upi_reference}: {current.amount_minor} paise here "
                    f"vs {other.amount_minor} paise in the other source",
                    "High",
                )
            # 6. Conflicting status between linked sources.
            if (
                current.status_text
                and other.status_text
                and current.status_text.lower() != other.status_text.lower()
            ):
                add_flag(
                    "conflicting_status",
                    current.id,
                    f"Status '{current.status_text}' here vs '{other.status_text}' "
                    "in the other source",
                    "Medium",
                )

    for transaction in transactions:
        # 3. A claimed successful payment with a reference but no counterpart.
        if (
            transaction.upi_reference
            and _contains(transaction.status_text, SUCCESS_WORDS)
            and transaction.id not in linked_ids
        ):
            add_flag(
                "missing_confirmation",
                transaction.id,
                f"No counterpart found for reference {transaction.upi_reference}",
                "Low",
            )

    # 4. Repeated failed transactions (same amount and recipient).
    failed_groups: dict[tuple[str, int], list[Transaction]] = defaultdict(list)
    for transaction in transactions:
        if _contains(transaction.status_text, FAILED_WORDS):
            failed_groups[(transaction.counterparty, transaction.amount_minor)].append(transaction)
    for (counterparty, amount), group in failed_groups.items():
        if len(group) < 2:
            continue
        for item in group:
            add_flag(
                "repeated_failed",
                item.id,
                f"{len(group)} failed attempts of {amount} paise to '{counterparty}'",
                "Medium",
            )

    # 5. More than five transactions within ten minutes.
    ordered = sorted(transactions, key=_occurred_at)
    for start_index, first in enumerate(ordered):
        window = [
            item
            for item in ordered[start_index:]
            if _occurred_at(item) - _occurred_at(first) <= FREQUENCY_WINDOW
        ]
        if len(window) > FREQUENCY_LIMIT:
            for item in window:
                add_flag(
                    "unusual_frequency",
                    item.id,
                    f"{len(window)} transactions within 10 minutes "
                    f"(starting {_occurred_at(first).isoformat()})",
                    "Medium",
                )

    session.commit()
    return created
