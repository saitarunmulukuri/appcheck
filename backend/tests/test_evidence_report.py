import hashlib

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.workers import evidence_worker

CSV = "Date,To,Amount,UPI Ref No\n" "01/12/2026,Shop,100.00,R1\n" "02/12/2026,Shop,100.00,R2\n"

DUPLICATE_CSV = (
    "Date,To,Amount,UPI Ref No\n" "01/12/2026,Shop,100.00,R9\n" "01/12/2026,Shop,100.00,R9\n"
)


def upload(client: TestClient, content: str = CSV):
    return client.post(
        "/api/v1/evidence",
        files={"file": ("statement.csv", content.encode(), "text/csv")},
    )


def run_parse(
    monkeypatch: pytest.MonkeyPatch,
    session_factory: sessionmaker[Session],
    settings: Settings,
    evidence_id: str,
) -> None:
    monkeypatch.setattr(evidence_worker, "SessionLocal", session_factory)
    monkeypatch.setattr(evidence_worker, "get_settings", lambda: settings)
    evidence_worker.parse_evidence(evidence_id)


def test_report_requires_a_completed_import(client: TestClient) -> None:
    evidence_id = upload(client).json()["id"]

    response = client.get(f"/api/v1/evidence/{evidence_id}/report.json")

    assert response.status_code == 409
    assert response.json()["detail"] == "The report requires a completed import"


def test_report_unknown_evidence_returns_404(client: TestClient) -> None:
    assert client.get("/api/v1/evidence/nope/report.json").status_code == 404


def test_report_json_contains_hash_totals_and_disclaimer(
    client: TestClient,
    queue,
    monkeypatch: pytest.MonkeyPatch,
    session_factory: sessionmaker[Session],
    settings: Settings,
) -> None:
    evidence_id = upload(client).json()["id"]
    run_parse(monkeypatch, session_factory, settings, evidence_id)

    body = client.get(f"/api/v1/evidence/{evidence_id}/report.json").json()

    assert body["evidence"]["sha256"] == hashlib.sha256(CSV.encode()).hexdigest()
    assert body["transactions"]["count"] == 2
    assert body["transactions"]["totals_by_counterparty"] == {"Shop": 20000}
    assert body["transactions"]["totals_by_period"] == {"2026-12": 20000}
    assert body["report"]["disclaimer"] == (
        "not independently verified as court-admissible evidence."
    )
    assert [event["action"] for event in body["custody"]][:2] == ["imported", "parsed"]


def test_report_repeated_payment_indicator(
    client: TestClient,
    queue,
    monkeypatch: pytest.MonkeyPatch,
    session_factory: sessionmaker[Session],
    settings: Settings,
) -> None:
    evidence_id = upload(client).json()["id"]
    run_parse(monkeypatch, session_factory, settings, evidence_id)

    body = client.get(f"/api/v1/evidence/{evidence_id}/report.json").json()

    repeated = body["indicators"]["repeated_payments"]
    assert len(repeated) == 1
    assert repeated[0]["amount_minor"] == 10000
    assert repeated[0]["counterparty"] == "Shop"
    assert repeated[0]["dates"] == ["2026-12-01", "2026-12-02"]
    assert body["indicators"]["duplicate_references"] == []


def test_report_duplicate_reference_indicator(
    client: TestClient,
    queue,
    monkeypatch: pytest.MonkeyPatch,
    session_factory: sessionmaker[Session],
    settings: Settings,
) -> None:
    evidence_id = upload(client, DUPLICATE_CSV).json()["id"]
    run_parse(monkeypatch, session_factory, settings, evidence_id)

    body = client.get(f"/api/v1/evidence/{evidence_id}/report.json").json()

    duplicates = body["indicators"]["duplicate_references"]
    assert len(duplicates) == 1
    assert duplicates[0]["reference"] == "R9"
    assert duplicates[0]["count"] == 2


def test_report_html_is_printable_and_escaped(
    client: TestClient,
    queue,
    monkeypatch: pytest.MonkeyPatch,
    session_factory: sessionmaker[Session],
    settings: Settings,
) -> None:
    response = upload(client)
    evidence_id = response.json()["id"]
    run_parse(monkeypatch, session_factory, settings, evidence_id)

    html = client.get(f"/api/v1/evidence/{evidence_id}/report").text

    assert "PayShield forensic evidence report" in html
    assert response.json()["sha256"] in html
    assert "not independently verified as court-admissible evidence." in html
    assert "@media print" in html
