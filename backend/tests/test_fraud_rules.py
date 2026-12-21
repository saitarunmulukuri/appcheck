from collections import Counter
from datetime import UTC, date, datetime, time

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.models.evidence import EvidenceImport, Transaction
from app.models.fraud import FraudFlag, RuleSetting
from app.services.correlation_service import correlate_transactions
from app.services.fraud_rules import evaluate_rules

RULE_IDS = (
    "duplicate_reference",
    "amount_mismatch",
    "missing_confirmation",
    "repeated_failed",
    "unusual_frequency",
    "conflicting_status",
)


def seed_rules(session: Session) -> None:
    now = datetime.now(UTC)
    for rule_id in RULE_IDS:
        session.add(
            RuleSetting(
                rule_id=rule_id,
                title=rule_id.replace("_", " "),
                description="test rule",
                recommendation=f"Verify this before acting ({rule_id}).",
                enabled=True,
                updated_at=now,
            )
        )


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
    occurred_time: time = time(10, 0),
    counterparty: str = "Shop",
    status_text: str | None = None,
) -> Transaction:
    transaction = Transaction(
        evidence_id=evidence_id,
        occurred_date=occurred,
        occurred_time=occurred_time,
        source_app="PhonePe",
        counterparty=counterparty,
        direction="debit",
        amount_minor=amount,
        currency="INR",
        upi_reference=reference,
        status_text=status_text,
        source_file_sha256="a" * 64,
        row_number=1,
        raw_row="[]",
        parse_confidence="High",
        created_at=datetime.now(UTC),
    )
    session.add(transaction)
    session.flush()
    return transaction


def flag_counts(session: Session) -> Counter:
    return Counter(flag.rule_id for flag in session.scalars(select(FraudFlag)).all())


def test_duplicate_reference_flags_each_row(session_factory: sessionmaker[Session]) -> None:
    with session_factory() as session:
        seed_rules(session)
        evidence = add_evidence(session, "a")
        add_transaction(session, evidence, reference="R1")
        add_transaction(session, evidence, reference="R1")
        session.commit()
        evaluate_rules(session, evidence)

    with session_factory() as session:
        assert flag_counts(session)["duplicate_reference"] == 2


def test_amount_mismatch_flags_both_sources(
    session_factory: sessionmaker[Session],
) -> None:
    with session_factory() as session:
        seed_rules(session)
        first = add_evidence(session, "a")
        second = add_evidence(session, "b")
        add_transaction(session, first, reference="R1", amount=100)
        add_transaction(session, second, reference="R1", amount=250)
        session.commit()
        correlate_transactions(session)
        evaluate_rules(session, first)

    with session_factory() as session:
        flags = session.scalars(select(FraudFlag)).all()
        assert [flag.rule_id for flag in flags] == ["amount_mismatch"]
        assert flags[0].evidence is not None
        assert "vs" in flags[0].evidence


def test_missing_confirmation_for_claimed_payment(
    session_factory: sessionmaker[Session],
) -> None:
    with session_factory() as session:
        seed_rules(session)
        evidence = add_evidence(session, "a")
        add_transaction(session, evidence, reference="R9", status_text="SUCCESS")
        session.commit()
        evaluate_rules(session, evidence)

    with session_factory() as session:
        flags = session.scalars(select(FraudFlag)).all()
        assert [flag.rule_id for flag in flags] == ["missing_confirmation"]
        assert flags[0].confidence == "Low"


def test_repeated_failed_transactions(session_factory: sessionmaker[Session]) -> None:
    with session_factory() as session:
        seed_rules(session)
        evidence = add_evidence(session, "a")
        add_transaction(session, evidence, amount=100, status_text="FAILED")
        add_transaction(session, evidence, amount=100, status_text="FAILED")
        session.commit()
        evaluate_rules(session, evidence)

    with session_factory() as session:
        assert flag_counts(session)["repeated_failed"] == 2


def test_unusual_frequency(session_factory: sessionmaker[Session]) -> None:
    with session_factory() as session:
        seed_rules(session)
        evidence = add_evidence(session, "a")
        for minute in range(6):
            add_transaction(session, evidence, occurred_time=time(10, minute))
        session.commit()
        evaluate_rules(session, evidence)

    with session_factory() as session:
        assert flag_counts(session)["unusual_frequency"] == 6


def test_conflicting_status_between_sources(
    session_factory: sessionmaker[Session],
) -> None:
    with session_factory() as session:
        seed_rules(session)
        first = add_evidence(session, "a")
        second = add_evidence(session, "b")
        add_transaction(session, first, reference="R1", status_text="SUCCESS")
        add_transaction(session, second, reference="R1", status_text="FAILED")
        session.commit()
        correlate_transactions(session)
        evaluate_rules(session, first)

    with session_factory() as session:
        assert flag_counts(session)["conflicting_status"] == 1


def test_disabled_rule_produces_no_flags(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    response = client.patch("/api/v1/rules/duplicate_reference", json={"enabled": False})
    # No rules exist in this fresh test DB until they are seeded.
    assert response.status_code == 404

    with session_factory() as session:
        seed_rules(session)
        evidence = add_evidence(session, "a")
        add_transaction(session, evidence, reference="R1")
        add_transaction(session, evidence, reference="R1")
        session.commit()

    toggled = client.patch("/api/v1/rules/duplicate_reference", json={"enabled": False})
    assert toggled.status_code == 200
    assert toggled.json()["enabled"] is False

    with session_factory() as session:
        evaluate_rules(session, evidence)
    with session_factory() as session:
        assert flag_counts(session)["duplicate_reference"] == 0


def test_flags_endpoint_includes_recommendations(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    with session_factory() as session:
        seed_rules(session)
        evidence = add_evidence(session, "a")
        add_transaction(session, evidence, reference="R1", status_text="SUCCESS")
        add_transaction(session, evidence, reference="R1", status_text="SUCCESS")
        session.commit()
        evaluate_rules(session, evidence)

    response = client.get(f"/api/v1/evidence/{evidence}/flags")

    assert response.status_code == 200
    flags = response.json()
    assert flags
    assert all(flag["recommendation"].strip() for flag in flags)
    assert all(flag["rule_title"] for flag in flags)
    assert client.get("/api/v1/evidence/nope/flags").status_code == 404


def test_rules_endpoint_lists_and_toggles(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    with session_factory() as session:
        seed_rules(session)
        session.commit()

    rules = client.get("/api/v1/rules").json()

    assert len(rules) == 6
    assert all(rule["recommendation"].strip() for rule in rules)

    updated = client.patch("/api/v1/rules/unusual_frequency", json={"enabled": False})
    assert updated.status_code == 200
    assert updated.json()["enabled"] is False
    assert client.patch("/api/v1/rules/unknown", json={"enabled": True}).status_code == 404


def test_toggling_a_rule_refreshes_existing_flags(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    with session_factory() as session:
        seed_rules(session)
        evidence = add_evidence(session, "a")
        add_transaction(session, evidence, reference="R1")
        add_transaction(session, evidence, reference="R1")
        session.commit()
        evaluate_rules(session, evidence)

    with session_factory() as session:
        assert flag_counts(session)["duplicate_reference"] == 2

    disabled = client.patch("/api/v1/rules/duplicate_reference", json={"enabled": False})
    assert disabled.status_code == 200
    with session_factory() as session:
        assert flag_counts(session)["duplicate_reference"] == 0

    enabled = client.patch("/api/v1/rules/duplicate_reference", json={"enabled": True})
    assert enabled.status_code == 200
    with session_factory() as session:
        assert flag_counts(session)["duplicate_reference"] == 2


def test_correlate_endpoint_refreshes_flags(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    with session_factory() as session:
        seed_rules(session)
        first = add_evidence(session, "a")
        second = add_evidence(session, "b")
        add_transaction(session, first, reference="R1", amount=10000)
        add_transaction(session, second, reference="R1", amount=25000)
        session.commit()

    with session_factory() as session:
        assert flag_counts(session)["amount_mismatch"] == 0

    response = client.post(f"/api/v1/evidence/{first}/correlate")

    assert response.status_code == 200
    assert response.json() == {"links_created": 1}
    with session_factory() as session:
        assert flag_counts(session)["amount_mismatch"] == 1
