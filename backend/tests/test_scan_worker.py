from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from redis.exceptions import RedisError
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.api.routes import scans as scans_module
from app.core.config import Settings
from app.models.scan import Scan
from app.models.scan_status import ScanStatus
from app.services import scan_service
from app.services.mobsf_client import MobsfError
from app.workers import scan_worker


class FakeMobsfClient:
    """Stand-in for MobsfClient that records calls."""

    def __init__(self, report: str = '{"app_name": "demo"}', fail_on: str | None = None) -> None:
        self.report = report
        self.fail_on = fail_on
        self.calls: list[str] = []
        self.closed = False

    def upload_apk(self, apk_path: Path) -> str:
        self.calls.append("upload")
        if self.fail_on == "upload":
            raise MobsfError("upload broke")
        assert apk_path.is_file()
        return "f" * 32

    def start_scan(self, file_hash: str) -> None:
        self.calls.append("scan")
        if self.fail_on == "scan":
            raise MobsfError("scan broke")

    def fetch_json_report(self, file_hash: str) -> str:
        self.calls.append("report")
        return self.report

    def close(self) -> None:
        self.closed = True


FIXTURE_APK = Path(__file__).parent / "fixtures" / "synthetic_sample.apk"


def prepare_scan(
    monkeypatch: pytest.MonkeyPatch,
    session_factory: sessionmaker[Session],
    settings: Settings,
    fake: FakeMobsfClient,
    *,
    store_apk: bool = True,
    apk_bytes: bytes = b"apk",
) -> str:
    monkeypatch.setattr(scan_worker, "SessionLocal", session_factory)
    monkeypatch.setattr(scan_worker, "get_settings", lambda: settings)
    monkeypatch.setattr(scan_worker, "build_client", lambda _settings: fake)
    with session_factory() as session:
        scan = scan_service.create_scan(
            session,
            sha256="a" * 64,
            filename="app.apk",
            size_bytes=len(apk_bytes),
        )
    if store_apk:
        uploads = Path(settings.upload_dir)
        uploads.mkdir(parents=True, exist_ok=True)
        (uploads / f"{scan.sha256}.apk").write_bytes(apk_bytes)
    return scan.id


def test_run_scan_completes_and_stores_raw_report(
    monkeypatch: pytest.MonkeyPatch,
    session_factory: sessionmaker[Session],
    settings: Settings,
) -> None:
    fake = FakeMobsfClient(report='{"app_name": "demo", "score": 42}')
    scan_id = prepare_scan(
        monkeypatch,
        session_factory,
        settings,
        fake,
        apk_bytes=FIXTURE_APK.read_bytes(),
    )

    scan_worker.run_scan(scan_id)

    with session_factory() as session:
        scan = session.get(Scan, scan_id)
        assert scan is not None
        assert scan.status == ScanStatus.COMPLETED.value
        assert scan.scan_completeness == "complete"
        assert scan.error is None
    report_path = Path(settings.reports_dir) / f"{scan_id}.json"
    assert report_path.read_text(encoding="utf-8") == fake.report
    assert fake.calls == ["upload", "scan", "report"]
    assert fake.closed


def test_run_scan_marks_partial_when_mobsf_fails_on_valid_apk(
    monkeypatch: pytest.MonkeyPatch,
    session_factory: sessionmaker[Session],
    settings: Settings,
) -> None:
    fake = FakeMobsfClient(fail_on="scan")
    scan_id = prepare_scan(
        monkeypatch,
        session_factory,
        settings,
        fake,
        apk_bytes=FIXTURE_APK.read_bytes(),
    )

    scan_worker.run_scan(scan_id)

    with session_factory() as session:
        scan = session.get(Scan, scan_id)
        assert scan is not None
        assert scan.status == ScanStatus.PARTIAL.value
        assert scan.scan_completeness == "partial"
        assert scan.package_name == "com.appcheck.fixture"
    assert fake.closed


def test_run_scan_marks_failed_when_all_engines_fail(
    monkeypatch: pytest.MonkeyPatch,
    session_factory: sessionmaker[Session],
    settings: Settings,
) -> None:
    fake = FakeMobsfClient(fail_on="scan")
    scan_id = prepare_scan(monkeypatch, session_factory, settings, fake)

    scan_worker.run_scan(scan_id)

    with session_factory() as session:
        scan = session.get(Scan, scan_id)
        assert scan is not None
        assert scan.status == ScanStatus.FAILED.value
        assert scan.scan_completeness == "incomplete"
        assert scan.error is not None
        assert "scan broke" in scan.error
    assert not (Path(settings.reports_dir) / f"{scan_id}.json").exists()
    assert fake.closed


def test_run_scan_fails_when_stored_apk_is_missing(
    monkeypatch: pytest.MonkeyPatch,
    session_factory: sessionmaker[Session],
    settings: Settings,
) -> None:
    fake = FakeMobsfClient()
    scan_id = prepare_scan(monkeypatch, session_factory, settings, fake, store_apk=False)

    with pytest.raises(FileNotFoundError):
        scan_worker.run_scan(scan_id)

    with session_factory() as session:
        scan = session.get(Scan, scan_id)
        assert scan is not None
        assert scan.status == ScanStatus.FAILED.value
        assert scan.error is not None
        assert "missing" in scan.error
    assert fake.calls == []


def test_run_scan_ignores_unknown_scan(
    monkeypatch: pytest.MonkeyPatch,
    session_factory: sessionmaker[Session],
    settings: Settings,
) -> None:
    fake = FakeMobsfClient()
    monkeypatch.setattr(scan_worker, "SessionLocal", session_factory)
    monkeypatch.setattr(scan_worker, "get_settings", lambda: settings)

    scan_worker.run_scan("does-not-exist")

    assert fake.calls == []


def test_extract_metadata_reads_mobsf_fields() -> None:
    report = (
        '{"app_name": "Demo", "package_name": "com.demo", '
        '"version_name": "1.2", "version_code": "7"}'
    )

    metadata = scan_worker.extract_metadata(report)

    assert metadata.application_name == "Demo"
    assert metadata.package_name == "com.demo"
    assert metadata.version_name == "1.2"
    assert metadata.version_code == 7


def test_extract_metadata_keeps_missing_values_none() -> None:
    metadata = scan_worker.extract_metadata('{"app_name": "Demo", "version_code": "abc"}')

    assert metadata.application_name == "Demo"
    assert metadata.package_name is None
    assert metadata.version_name is None
    assert metadata.version_code is None


def test_extract_metadata_handles_invalid_json() -> None:
    metadata = scan_worker.extract_metadata("not json")

    assert metadata == scan_worker.AppMetadata(None, None, None, None)


def test_upload_enqueues_scan_job(
    client: TestClient,
    queue: Any,
    make_apk,
) -> None:
    response = client.post(
        "/api/v1/scans",
        files={"file": ("sample.apk", make_apk(), "application/vnd.android.package-archive")},
    )

    assert response.status_code == 202
    scan_id = response.json()["scan_id"]
    assert len(queue.jobs) == 1
    func, args, kwargs = queue.jobs[0]
    assert func is scan_worker.run_scan
    assert args == (scan_id,)
    assert kwargs == {"job_id": scan_id, "job_timeout": 3600}


def test_scan_runs_inline_when_queue_is_down_and_sync_fallback_is_on(
    client: TestClient,
    queue: Any,
    settings: Settings,
    make_apk,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings.sync_fallback = True
    queue.fail_with = RedisError("redis is down")
    ran: list[str] = []
    monkeypatch.setattr(scans_module, "run_scan", lambda scan_id: ran.append(scan_id))

    response = client.post(
        "/api/v1/scans",
        files={"file": ("sample.apk", make_apk(), "application/vnd.android.package-archive")},
    )

    assert response.status_code == 202
    assert ran == [response.json()["scan_id"]]


def test_upload_returns_503_and_cleans_up_when_queue_unavailable(
    client: TestClient,
    queue: Any,
    session_factory: sessionmaker[Session],
    settings: Settings,
    make_apk,
) -> None:
    queue.fail_with = RedisError("redis is down")

    response = client.post(
        "/api/v1/scans",
        files={"file": ("sample.apk", make_apk(), "application/vnd.android.package-archive")},
    )

    assert response.status_code == 503
    with session_factory() as session:
        assert session.scalars(select(Scan)).all() == []
    assert list(Path(settings.upload_dir).glob("*.apk")) == []
