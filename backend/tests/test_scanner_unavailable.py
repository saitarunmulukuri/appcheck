from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.api.routes import scans as scans_module
from app.core.config import Settings
from app.models.scan import Scan

UPLOAD_URL = "/api/v1/scans"
APK_MEDIA_TYPE = "application/vnd.android.package-archive"
MESSAGE = (
    "The APK scanner is unavailable, so this scan could not start. "
    "Check the system status in Settings."
)


def upload(client: TestClient, content: bytes):
    return client.post(
        UPLOAD_URL,
        files={"file": ("sample.apk", content, APK_MEDIA_TYPE)},
    )


def test_upload_returns_503_when_scanner_is_unavailable(
    client: TestClient,
    session_factory: sessionmaker[Session],
    settings: Settings,
    make_apk: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(scans_module, "check_mobsf", lambda base_url, key: False)

    response = upload(client, make_apk())

    assert response.status_code == 503
    assert response.json() == {"detail": MESSAGE}
    with session_factory() as session:
        assert session.scalars(select(Scan)).all() == []
    assert list(Path(settings.upload_dir).glob("*.apk")) == []


def test_upload_works_when_scanner_is_available(
    client: TestClient,
    make_apk: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(scans_module, "check_mobsf", lambda base_url, key: True)

    response = upload(client, make_apk())

    assert response.status_code == 202
    assert response.json()["status"] == "Queued"
