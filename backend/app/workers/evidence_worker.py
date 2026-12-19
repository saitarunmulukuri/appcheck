from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import delete

from app.core.config import get_settings
from app.database.session import SessionLocal
from app.models.evidence import EvidenceImport, Transaction
from app.services.correlation_service import correlate_transactions
from app.services.evidence_service import add_custody
from app.services.fraud_rules import evaluate_rules
from app.services.statement_parsers.csv_parser import parse_statement


def _utcnow() -> datetime:
    return datetime.now(UTC)


def parse_evidence(evidence_id: str) -> None:
    """RQ job: parse a stored CSV statement into transaction rows."""
    settings = get_settings()
    with SessionLocal() as session:
        evidence = session.get(EvidenceImport, evidence_id)
        if evidence is None:
            return
        try:
            evidence.status = "Parsing"
            evidence.updated_at = _utcnow()
            session.commit()

            path = Path(settings.evidence_dir) / f"{evidence.sha256}.csv"
            if not path.is_file():
                raise FileNotFoundError("The stored statement is missing")

            text = path.read_text(encoding="utf-8-sig", errors="replace")
            result = parse_statement(text)

            session.execute(delete(Transaction).where(Transaction.evidence_id == evidence_id))
            now = _utcnow()
            for item in result.transactions:
                session.add(
                    Transaction(
                        evidence_id=evidence_id,
                        occurred_date=item.occurred_date,
                        occurred_time=item.occurred_time,
                        source_app=item.source_app,
                        counterparty=item.counterparty,
                        direction=item.direction,
                        amount_minor=item.amount_minor,
                        currency="INR",
                        upi_reference=item.upi_reference,
                        status_text=item.status_text,
                        source_file_sha256=evidence.sha256,
                        row_number=item.row_number,
                        raw_row=item.raw_row,
                        parse_confidence=item.parse_confidence,
                        transaction_id=None,
                        verification_status="unverified",
                        evidence_source="csv",
                        created_at=now,
                    )
                )
            evidence.row_count = len(result.transactions)
            evidence.status = "Completed"
            evidence.error = None
            evidence.updated_at = now
            session.commit()
            add_custody(
                session,
                evidence_id,
                "parsed",
                (
                    f"rows={len(result.transactions)} skipped={result.skipped_rows} "
                    f"source={result.detected_source}"
                ),
            )
            correlate_transactions(session, evidence_id=evidence_id)
            evaluate_rules(session, evidence_id)
        except Exception as exc:
            session.rollback()
            failed = session.get(EvidenceImport, evidence_id)
            if failed is not None:
                failed.status = "Failed"
                failed.error = f"{type(exc).__name__}: {exc}"[:1000]
                failed.updated_at = _utcnow()
                session.commit()
                add_custody(session, evidence_id, "parse_failed", failed.error)
            raise
