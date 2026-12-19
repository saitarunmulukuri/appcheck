from datetime import UTC, date, datetime, time

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.models.evidence import CustodyEvent, EvidenceImport, Transaction


def seed(session_factory: sessionmaker[Session]) -> tuple[str, int]:
    now = datetime.now(UTC)
    with session_factory() as session:
        evidence = EvidenceImport(
            id="ev-1",
            sha256="a" * 64,
            original_filename="statement.csv",
            content_type="csv",
            size_bytes=10,
            status="Completed",
            row_count=1,
            created_at=now,
            updated_at=now,
        )
        session.add(evidence)
        session.flush()
        transaction = Transaction(
            evidence_id=evidence.id,
            occurred_date=date(2026, 12, 1),
            occurred_time=time(10, 15),
            source_app="PhonePe",
            counterparty="Shop",
            direction="debit",
            amount_minor=12345,
            currency="INR",
            upi_reference="R1",
            status_text="SUCCESS",
            source_file_sha256=evidence.sha256,
            row_number=2,
            raw_row="[]",
            parse_confidence="High",
            transaction_id=None,
            verification_status="unverified",
            evidence_source="csv",
            created_at=now,
        )
        session.add(transaction)
        session.add(
            CustodyEvent(
                evidence_id=evidence.id,
                action="imported",
                actor="local-user",
                detail="sha256=aaaa... file=statement.csv",
                created_at=now,
            )
        )
        session.commit()
        return evidence.id, transaction.id


def test_transaction_detail_includes_evidence_and_custody(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    evidence_id, transaction_id = seed(session_factory)

    response = client.get(f"/api/v1/transactions/{transaction_id}")

    assert response.status_code == 200
    body = response.json()
    assert body["transaction"]["counterparty"] == "Shop"
    assert body["transaction"]["verification_status"] == "unverified"
    assert body["transaction"]["evidence_source"] == "csv"
    assert body["transaction"]["transaction_id"] is None
    assert body["evidence"]["id"] == evidence_id
    assert body["evidence"]["sha256"] == "a" * 64
    assert body["custody"][0]["action"] == "imported"


def test_transaction_detail_unknown_id_returns_404(client: TestClient) -> None:
    assert client.get("/api/v1/transactions/9999").status_code == 404
