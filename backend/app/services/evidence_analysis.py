from collections import defaultdict
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.evidence import CustodyEvent, EvidenceImport, Transaction
from app.models.fraud import FraudFlag, RuleSetting

DISCLAIMER = "not independently verified as court-admissible evidence."


def _period(transaction: Transaction) -> str:
    return transaction.occurred_date.strftime("%Y-%m")


def _totals(transactions: list[Transaction], key: Any) -> dict[str, int]:
    totals: dict[str, int] = defaultdict(int)
    for transaction in transactions:
        totals[key(transaction)] += transaction.amount_minor
    return dict(sorted(totals.items()))


def build_evidence_report(session: Session, evidence_id: str) -> dict[str, Any] | None:
    """Assemble everything a forensic report needs from real stored data."""
    evidence = session.get(EvidenceImport, evidence_id)
    if evidence is None:
        return None

    transactions = list(
        session.scalars(
            select(Transaction)
            .where(Transaction.evidence_id == evidence_id)
            .order_by(Transaction.occurred_date, Transaction.row_number)
        ).all()
    )
    custody = list(
        session.scalars(
            select(CustodyEvent)
            .where(CustodyEvent.evidence_id == evidence_id)
            .order_by(CustodyEvent.id)
        ).all()
    )
    transaction_ids = [transaction.id for transaction in transactions]
    flag_rows: list[tuple[FraudFlag, RuleSetting]] = []
    if transaction_ids:
        flag_rows = [
            (flag, setting)
            for flag, setting in session.execute(
                select(FraudFlag, RuleSetting)
                .join(RuleSetting, FraudFlag.rule_id == RuleSetting.rule_id)
                .where(FraudFlag.transaction_id.in_(transaction_ids))
                .order_by(FraudFlag.id)
            ).all()
        ]

    by_reference: dict[str, list[Transaction]] = defaultdict(list)
    for transaction in transactions:
        if transaction.upi_reference:
            by_reference[transaction.upi_reference].append(transaction)
    duplicate_references = [
        {
            "reference": reference,
            "count": len(group),
            "transaction_ids": [item.id for item in group],
        }
        for reference, group in sorted(by_reference.items())
        if len(group) > 1
    ]

    by_amount_counterparty: dict[tuple[int, str], list[Transaction]] = defaultdict(list)
    for transaction in transactions:
        by_amount_counterparty[(transaction.amount_minor, transaction.counterparty)].append(
            transaction
        )
    repeated_payments = []
    for (amount, counterparty), group in sorted(by_amount_counterparty.items()):
        dates = sorted({item.occurred_date.isoformat() for item in group})
        if len(dates) > 1:
            repeated_payments.append(
                {
                    "amount_minor": amount,
                    "counterparty": counterparty,
                    "dates": dates,
                    "count": len(group),
                    "transaction_ids": [item.id for item in group],
                }
            )

    return {
        "report": {
            "title": "PayShield forensic evidence report",
            "generated_at": datetime.now(UTC).isoformat(),
            "label": "indicative results, for human review",
            "disclaimer": DISCLAIMER,
        },
        "evidence": {
            "id": evidence.id,
            "source_file": evidence.original_filename,
            "sha256": evidence.sha256,
            "size_bytes": evidence.size_bytes,
            "status": evidence.status,
            "imported_at": evidence.created_at.isoformat(),
            "updated_at": evidence.updated_at.isoformat(),
        },
        "custody": [
            {
                "action": event.action,
                "actor": event.actor,
                "detail": event.detail,
                "at": event.created_at.isoformat(),
            }
            for event in custody
        ],
        "transactions": {
            "count": len(transactions),
            "totals_by_counterparty": _totals(
                transactions, lambda item: item.counterparty or "unknown"
            ),
            "totals_by_period": _totals(transactions, _period),
        },
        "indicators": {
            "duplicate_references": duplicate_references,
            "repeated_payments": repeated_payments,
        },
        "flags": [
            {
                "rule_id": flag.rule_id,
                "rule_title": setting.title,
                "recommendation": setting.recommendation,
                "confidence": flag.confidence,
                "evidence": flag.evidence,
                "transaction_id": flag.transaction_id,
                "status": flag.status,
            }
            for flag, setting in flag_rows
        ],
    }
