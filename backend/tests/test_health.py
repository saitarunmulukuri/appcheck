import pytest
from fastapi.testclient import TestClient

from app.services import readiness
from app.services.readiness import collect_readiness


def test_live_health(client: TestClient) -> None:
    response = client.get("/health/live")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "payshield-api"}


def test_ready_returns_200_when_all_dependencies_are_up(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(readiness, "check_redis", lambda url: True)
    monkeypatch.setattr(readiness, "check_mobsf", lambda base_url, key: True)

    response = client.get("/health/ready")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ready"
    assert body["checks"] == {"database": "ok", "redis": "ok", "mobsf": "ok"}


def test_ready_returns_503_when_mobsf_is_down(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(readiness, "check_redis", lambda url: True)
    monkeypatch.setattr(readiness, "check_mobsf", lambda base_url, key: False)

    response = client.get("/health/ready")

    assert response.status_code == 503
    detail = response.json()["detail"]
    assert detail["status"] == "unavailable"
    assert detail["checks"]["mobsf"] == "unavailable"
    assert detail["checks"]["database"] == "ok"


def test_ready_never_includes_secrets(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(readiness, "check_redis", lambda url: True)
    monkeypatch.setattr(readiness, "check_mobsf", lambda base_url, key: False)

    response = client.get("/health/ready")

    assert "test-only-key" not in response.text


def test_collect_readiness_reports_each_dependency(
    session_factory,
    settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(readiness, "check_redis", lambda url: False)
    monkeypatch.setattr(readiness, "check_mobsf", lambda base_url, key: True)

    with session_factory() as session:
        checks = collect_readiness(session, settings)

    assert checks == {"database": "ok", "redis": "unavailable", "mobsf": "ok"}
