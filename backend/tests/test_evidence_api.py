import hashlib
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.models.evidence import EvidenceImport
from app.services.statement_parsers.csv_parser import StatementParseError
from app.workers import evidence_worker

CSV = "Date,To,Amount,UPI Ref No\n" "01/12/2026,Shop,100.00,R1\n" "02/12/2026,Ramesh,50.00,R2\n"


def upload(client: TestClient, content: bytes = CSV.encode(), filename: str = "statement.csv"):
    return client.post(
        "/api/v1/evidence",
        files={"file": (filename, content, "text/csv")},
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


def test_import_stores_hash_custody_and_enqueues(client: TestClient, queue) -> None:
    response = upload(client)

    assert response.status_code == 202
    body = response.json()
    assert body["sha256"] == hashlib.sha256(CSV.encode()).hexdigest()
    assert body["status"] == "Queued"
    assert body["content_type"] == "csv"

    assert len(queue.jobs) == 1
    assert queue.jobs[0][1] == (body["id"],)

    custody = client.get(f"/api/v1/evidence/{body['id']}/custody").json()
    assert [event["action"] for event in custody] == ["imported"]
    assert body["sha256"][:16] in custody[0]["detail"]


def test_import_rejects_wrong_extension(client: TestClient) -> None:
    assert upload(client, filename="statement.pdf").status_code == 415


def test_import_rejects_duplicate(client: TestClient) -> None:
    first = upload(client)
    second = upload(client)

    assert second.status_code == 409
    assert second.json()["detail"]["evidence_id"] == first.json()["id"]


def test_parse_worker_fills_transactions(
    client: TestClient,
    queue,
    monkeypatch: pytest.MonkeyPatch,
    session_factory: sessionmaker[Session],
    settings: Settings,
) -> None:
    evidence_id = upload(client).json()["id"]

    run_parse(monkeypatch, session_factory, settings, evidence_id)

    page = client.get(f"/api/v1/evidence/{evidence_id}/transactions").json()
    assert page["total"] == 2
    assert page["items"][0]["amount_minor"] == 10000
    assert page["items"][0]["counterparty"] == "Shop"

    detail = client.get(f"/api/v1/evidence/{evidence_id}").json()
    assert detail["status"] == "Completed"
    assert detail["row_count"] == 2

    custody = client.get(f"/api/v1/evidence/{evidence_id}/custody").json()
    assert [event["action"] for event in custody] == ["imported", "parsed"]


def test_transaction_filters(
    client: TestClient,
    queue,
    monkeypatch: pytest.MonkeyPatch,
    session_factory: sessionmaker[Session],
    settings: Settings,
) -> None:
    evidence_id = upload(client).json()["id"]
    run_parse(monkeypatch, session_factory, settings, evidence_id)

    by_name = client.get(
        f"/api/v1/evidence/{evidence_id}/transactions", params={"counterparty": "shop"}
    ).json()
    by_amount = client.get(
        f"/api/v1/evidence/{evidence_id}/transactions", params={"min_amount": 6000}
    ).json()
    bad_direction = client.get(
        f"/api/v1/evidence/{evidence_id}/transactions", params={"direction": "sideways"}
    )

    assert by_name["total"] == 1
    assert by_amount["total"] == 1
    assert bad_direction.status_code == 422


def test_transactions_unknown_evidence_returns_404(client: TestClient) -> None:
    assert client.get("/api/v1/evidence/nope/transactions").status_code == 404


def test_import_sync_fallback_processes_inline(
    client: TestClient,
    queue,
    monkeypatch: pytest.MonkeyPatch,
    session_factory: sessionmaker[Session],
    settings: Settings,
) -> None:
    monkeypatch.setattr(evidence_worker, "SessionLocal", session_factory)
    monkeypatch.setattr(evidence_worker, "get_settings", lambda: settings)
    settings.sync_fallback = True

    response = upload(client)

    assert response.status_code == 202
    assert queue.jobs == []
    evidence_id = response.json()["id"]
    detail = client.get(f"/api/v1/evidence/{evidence_id}").json()
    assert detail["status"] == "Completed"
    assert detail["row_count"] == 2
    page = client.get(f"/api/v1/evidence/{evidence_id}/transactions").json()
    assert page["total"] == 2


def test_parse_failure_marks_failed(
    client: TestClient,
    queue,
    monkeypatch: pytest.MonkeyPatch,
    session_factory: sessionmaker[Session],
    settings: Settings,
) -> None:
    body = upload(client).json()
    stored = Path(settings.evidence_dir) / f"{body['sha256']}.csv"
    stored.write_text("not a statement at all", encoding="utf-8")

    with pytest.raises(StatementParseError):
        run_parse(monkeypatch, session_factory, settings, body["id"])

    with session_factory() as session:
        evidence = session.get(EvidenceImport, body["id"])
        assert evidence is not None
        assert evidence.status == "Failed"
        assert evidence.error is not None
    custody = client.get(f"/api/v1/evidence/{body['id']}/custody").json()
    assert [event["action"] for event in custody] == ["imported", "parse_failed"]


def test_delete_removes_import_and_transactions_but_keeps_custody(
    client: TestClient,
    queue,
    monkeypatch: pytest.MonkeyPatch,
    session_factory: sessionmaker[Session],
    settings: Settings,
) -> None:
    from sqlalchemy import func, select

    from app.models.evidence import Transaction

    body = upload(client).json()
    run_parse(monkeypatch, session_factory, settings, body["id"])

    response = client.delete(f"/api/v1/evidence/{body['id']}")

    assert response.status_code == 204
    assert client.get(f"/api/v1/evidence/{body['id']}").status_code == 404
    assert client.get(f"/api/v1/evidence/{body['id']}/transactions").status_code == 404
    with session_factory() as session:
        assert session.scalar(select(func.count()).select_from(Transaction)) == 0
    assert not (Path(settings.evidence_dir) / f"{body['sha256']}.csv").exists()
    custody = client.get(f"/api/v1/evidence/{body['id']}/custody").json()
    assert [event["action"] for event in custody] == ["imported", "parsed", "deleted"]
