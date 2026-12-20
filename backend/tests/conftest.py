import io
import zipfile
from collections.abc import Callable, Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings, get_settings
from app.database.base import Base
from app.database.session import create_engine_for_url, get_db
from app.main import create_app
from app.workers.queue import get_queue


def build_apk(entries: dict[str, bytes] | None = None, *, manifest: bool = True) -> bytes:
    """Build an APK-like ZIP entirely in memory."""
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        if manifest:
            archive.writestr("AndroidManifest.xml", b"<manifest package='test'/>")
        archive.writestr("classes.dex", b"dex\n035\x00" + b"\x00" * 64)
        for name, data in (entries or {}).items():
            archive.writestr(name, data)
    return buffer.getvalue()


def build_encrypted_apk() -> bytes:
    """Build a ZIP whose entries carry the encryption flag."""
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("AndroidManifest.xml", b"<manifest/>")
        archive.writestr("classes.dex", b"dex")
    raw = bytearray(buffer.getvalue())
    for signature, flag_offset in ((b"PK\x03\x04", 6), (b"PK\x01\x02", 8)):
        start = 0
        while (index := raw.find(signature, start)) != -1:
            raw[index + flag_offset] |= 0x1
            start = index + 4
    return bytes(raw)


def corrupt_central_directory(data: bytes) -> bytes:
    """Make the ZIP end record claim a central directory larger than the file."""
    raw = bytearray(data)
    end = raw.rfind(b"PK\x05\x06")
    raw[end + 12 : end + 16] = (len(raw) + 1000).to_bytes(4, "little")
    return bytes(raw)


class FakeQueue:
    """Records enqueued jobs; can simulate an unavailable queue."""

    def __init__(self) -> None:
        self.jobs: list[tuple[object, tuple[Any, ...], dict[str, Any]]] = []
        self.fail_with: Exception | None = None

    def enqueue(self, func: object, *args: Any, **kwargs: Any) -> None:
        if self.fail_with is not None:
            raise self.fail_with
        self.jobs.append((func, args, kwargs))


@pytest.fixture()
def make_apk() -> Callable[..., bytes]:
    return build_apk


@pytest.fixture()
def corrupt_zip() -> Callable[[bytes], bytes]:
    return corrupt_central_directory


@pytest.fixture()
def encrypted_apk() -> bytes:
    return build_encrypted_apk()


@pytest.fixture()
def settings(tmp_path) -> Settings:
    return Settings(
        _env_file=None,
        environment="test",
        database_url=f"sqlite:///{tmp_path / 'test.db'}",
        upload_dir=str(tmp_path / "uploads"),
        reports_dir=str(tmp_path / "reports"),
        evidence_dir=str(tmp_path / "evidence"),
        redis_url="redis://localhost:6379/0",
        mobsf_api_key="test-only-key",
    )


@pytest.fixture()
def engine(settings: Settings) -> Iterator[Engine]:
    engine = create_engine_for_url(
        settings.database_url,
        busy_timeout_ms=settings.sqlite_busy_timeout_ms,
    )
    Base.metadata.create_all(engine)
    yield engine
    engine.dispose()


@pytest.fixture()
def session_factory(engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


@pytest.fixture()
def queue() -> FakeQueue:
    return FakeQueue()


@pytest.fixture()
def client(
    settings: Settings,
    session_factory: sessionmaker[Session],
    queue: FakeQueue,
    monkeypatch: pytest.MonkeyPatch,
) -> Iterator[TestClient]:
    app = create_app()

    # The unit tests do not run MobSF; the scanner check defaults to available
    # and individual tests override it.
    monkeypatch.setattr("app.api.routes.scans.check_mobsf", lambda base_url, key: True)

    def override_db() -> Iterator[Session]:
        session = session_factory()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_queue] = lambda: queue
    with TestClient(app) as test_client:
        yield test_client
