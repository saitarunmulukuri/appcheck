from fastapi.testclient import TestClient

from app.services import evidence_service


def test_api_responses_are_marked_no_store(client: TestClient) -> None:
    response = client.get("/api/v1/config")

    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["Referrer-Policy"] == "no-referrer"


def test_health_responses_are_not_marked_no_store(client: TestClient) -> None:
    response = client.get("/health/live")

    assert response.status_code == 200
    assert "Cache-Control" not in response.headers
    assert response.headers["X-Content-Type-Options"] == "nosniff"


def test_unhandled_errors_return_generic_json(client: TestClient, monkeypatch) -> None:
    def boom(*args: object, **kwargs: object) -> None:
        raise RuntimeError("database password is hunter2")

    monkeypatch.setattr(evidence_service, "create_import", boom)

    with TestClient(client.app, raise_server_exceptions=False) as error_client:
        response = error_client.post(
            "/api/v1/evidence",
            files={"file": ("statement.csv", b"Date,Amount\n2026-12-20,10\n", "text/csv")},
        )

    assert response.status_code == 500
    assert response.json() == {"detail": "Internal server error"}
    assert "hunter2" not in response.text
