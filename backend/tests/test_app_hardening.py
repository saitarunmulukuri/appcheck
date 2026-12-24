from fastapi.testclient import TestClient

from app.services import scan_service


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

    monkeypatch.setattr(scan_service, "get_scan", boom)

    with TestClient(client.app, raise_server_exceptions=False) as error_client:
        response = error_client.get("/api/v1/scans/scan-123")

    assert response.status_code == 500
    assert response.json() == {"detail": "Internal server error"}
    assert "hunter2" not in response.text
