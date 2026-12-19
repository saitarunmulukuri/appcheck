from datetime import UTC, date, datetime, time

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from app.models.correlation import TransactionLink
from app.models.evidence import EvidenceImport, Transaction
from app.services.correlation_service import correlate_transactions


def add_evidence(session: Session, key: str) -> str:
    now = datetime.now(UTC)
    evidence = EvidenceImport(
        id=f"ev-{key}",
        sha256=key.ljust(64, "0")[:64],
        original_filename=f"{key}.csv",
        content_type="csv",
        size_bytes=1,
        status="Completed",
        row_count=0,
        created_at=now,
        updated_at=now,
    )
    session.add(evidence)
    return evidence.id


def add_transaction(
    session: Session,
    evidence_id: str,
    *,
    reference: str | None = None,
    amount: int = 10000,
    occurred: date = date(2026, 12, 1),
    occurred_time: time | None = None,
) -> Transaction:
    transaction = Transaction(
        evidence_id=evidence_id,
        occurred_date=occurred,
        occurred_time=occurred_time,
        source_app="PhonePe",
        counterparty="Shop",
        direction="debit",
        amount_minor=amount,
        currency="INR",
        upi_reference=reference,
        status_text=None,
        source_file_sha256="a" * 64,
        row_number=1,
        raw_row="[]",
        parse_confidence="High",
        created_at=datetime.now(UTC),
    )
    session.add(transaction)
    session.flush()
    return transaction


def test_exact_reference_match_wins_over_amount(
    session_factory: sessionmaker[Session],
) -> None:
    with session_factory() as session:
        first = add_evidence(session, "a")
        second = add_evidence(session, "b")
        add_transaction(session, first, reference="R1", amount=100)
        add_transaction(session, second, reference="R1", amount=999)
        session.commit()

    with session_factory() as session:
        created = correlate_transactions(session)

    assert created == 1
    with session_factory() as session:
        link = session.scalar(select(TransactionLink))
        assert link is not None
        assert link.match_type == "exact_reference"
        assert link.confidence == "High"


def test_amount_match_within_window_is_possible(
    session_factory: sessionmaker[Session],
) -> None:
    with session_factory() as session:
        first = add_evidence(session, "a")
        second = add_evidence(session, "b")
        add_transaction(session, first, amount=5000, occurred_time=time(10, 0))
        add_transaction(session, second, amount=5000, occurred_time=time(11, 0))
        session.commit()

    with session_factory() as session:
        correlate_transactions(session)

    with session_factory() as session:
        link = session.scalar(select(TransactionLink))
        assert link is not None
        assert link.match_type == "possible_amount"
        assert link.confidence == "Medium"


def test_amount_match_outside_window_is_not_linked(
    session_factory: sessionmaker[Session],
) -> None:
    with session_factory() as session:
        first = add_evidence(session, "a")
        second = add_evidence(session, "b")
        add_transaction(session, first, amount=5000, occurred=date(2026, 12, 1))
        add_transaction(session, second, amount=5000, occurred=date(2026, 12, 5))
        session.commit()

    with session_factory() as session:
        assert correlate_transactions(session) == 0


def test_same_evidence_is_never_linked(
    session_factory: sessionmaker[Session],
) -> None:
    with session_factory() as session:
        first = add_evidence(session, "a")
        add_transaction(session, first, reference="R1")
        add_transaction(session, first, reference="R1")
        session.commit()

    with session_factory() as session:
        assert correlate_transactions(session) == 0


def test_rerun_is_idempotent(session_factory: sessionmaker[Session]) -> None:
    with session_factory() as session:
        first = add_evidence(session, "a")
        second = add_evidence(session, "b")
        add_transaction(session, first, reference="R1")
        add_transaction(session, second, reference="R1")
        session.commit()

    with session_factory() as session:
        assert correlate_transactions(session) == 1
    with session_factory() as session:
        assert correlate_transactions(session) == 0
        assert session.scalar(select(func.count()).select_from(TransactionLink)) == 1


def test_correlate_and_matches_endpoints(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    with session_factory() as session:
        first = add_evidence(session, "a")
        second = add_evidence(session, "b")
        left = add_transaction(session, first, reference="R1")
        right = add_transaction(session, second, reference="R1")
        session.commit()
        left_id, right_id = left.id, right.id

    response = client.post(f"/api/v1/evidence/{first}/correlate")
    matches = client.get(f"/api/v1/transactions/{left_id}/matches").json()

    assert response.status_code == 200
    assert response.json() == {"links_created": 1}
    assert len(matches) == 1
    assert matches[0]["match_type"] == "exact_reference"
    assert matches[0]["transaction"]["id"] == right_id

    assert client.post("/api/v1/evidence/nope/correlate").status_code == 404
    assert client.get("/api/v1/transactions/9999/matches").status_code == 404
