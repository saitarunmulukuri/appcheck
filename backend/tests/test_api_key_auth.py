from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.core.config import Settings

SECRET = "test-shared-key-0123456789"


def configure_key(settings: Settings) -> None:
    settings.payshield_api_key = SecretStr(SECRET)


def test_api_routes_require_the_key(client: TestClient, settings: Settings) -> None:
    configure_key(settings)

    for path in (
        "/api/v1/scans",
        "/api/v1/config",
        "/api/v1/overview",
        "/api/v1/rules",
        "/api/v1/evidence",
    ):
        assert client.get(path).status_code == 401, path


def test_wrong_key_is_rejected(client: TestClient, settings: Settings) -> None:
    configure_key(settings)

    response = client.get("/api/v1/scans", headers={"X-API-Key": "wrong-key"})

    assert response.status_code == 401
    assert response.json() == {"detail": "Invalid or missing API key"}


def test_correct_key_is_accepted(client: TestClient, settings: Settings) -> None:
    configure_key(settings)

    scans = client.get("/api/v1/scans", headers={"X-API-Key": SECRET})
    config = client.get("/api/v1/config", headers={"X-API-Key": SECRET})

    assert scans.status_code == 200
    assert config.status_code == 200


def test_health_stays_open(client: TestClient, settings: Settings) -> None:
    configure_key(settings)

    assert client.get("/health/live").status_code == 200


def test_key_is_never_echoed(client: TestClient, settings: Settings) -> None:
    configure_key(settings)

    response = client.get("/api/v1/scans", headers={"X-API-Key": "wrong-but-secret-like"})

    assert "wrong-but-secret-like" not in response.text
    assert SECRET not in response.text
