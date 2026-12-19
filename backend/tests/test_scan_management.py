from pathlib import Path
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.api.routes import scans as scans_module
from app.core.config import Settings
from app.models.scan import Scan
from app.models.scan_status import ScanStatus
from app.services import scan_service

LIST_URL = "/api/v1/scans"


class FakeMobsfClient:
    """Records delete_scan calls made during API cleanup."""

    instances: list["FakeMobsfClient"] = []

    def __init__(self, base_url: str, api_key: str) -> None:
        self.base_url = base_url
        self.deleted: list[str] = []
        self.closed = False
        FakeMobsfClient.instances.append(self)

    def delete_scan(self, file_hash: str) -> bool:
        self.deleted.append(file_hash)
        return True

    def close(self) -> None:
        self.closed = True


def seed(
    session_factory: sessionmaker[Session],
    *,
    count: int,
    status: ScanStatus = ScanStatus.QUEUED,
) -> list[str]:
    ids: list[str] = []
    with session_factory() as session:
        for index in range(count):
            scan = scan_service.create_scan(
                session,
                sha256=uuid4().hex * 2,
                filename=f"app-{index}.apk",
                size_bytes=100 + index,
            )
            scan.status = status.value
            session.commit()
            ids.append(scan.id)
    return ids


def test_list_is_empty_on_a_fresh_database(client: TestClient) -> None:
    response = client.get(LIST_URL)

    assert response.status_code == 200
    assert response.json() == {"items": [], "total": 0, "page": 1, "page_size": 20}


def test_list_paginates_and_reports_total(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    seed(session_factory, count=3)

    first = client.get(LIST_URL, params={"page": 1, "page_size": 2}).json()
    second = client.get(LIST_URL, params={"page": 2, "page_size": 2}).json()
    third = client.get(LIST_URL, params={"page": 3, "page_size": 2}).json()

    assert first["total"] == 3
    assert len(first["items"]) == 2
    assert len(second["items"]) == 1
    assert second["total"] == 3
    assert third["items"] == []
    assert third["total"] == 3


def test_list_rejects_invalid_pagination(client: TestClient) -> None:
    assert client.get(LIST_URL, params={"page": 0}).status_code == 422
    assert client.get(LIST_URL, params={"page_size": 0}).status_code == 422
    assert client.get(LIST_URL, params={"page_size": 101}).status_code == 422


def test_list_filters_by_status(client: TestClient, session_factory: sessionmaker[Session]) -> None:
    seed(session_factory, count=2, status=ScanStatus.COMPLETED)
    seed(session_factory, count=1, status=ScanStatus.FAILED)

    response = client.get(LIST_URL, params={"status": "Completed"})

    body = response.json()
    assert body["total"] == 2
    assert all(item["status"] == "Completed" for item in body["items"])


def test_list_rejects_unknown_status(client: TestClient) -> None:
    response = client.get(LIST_URL, params={"status": "Nope"})

    assert response.status_code == 422


def test_list_sorts_by_created_at(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    seed(session_factory, count=3)

    ascending = client.get(LIST_URL, params={"sort": "created_at"}).json()["items"]
    descending = client.get(LIST_URL, params={"sort": "-created_at"}).json()["items"]

    assert [item["scan_id"] for item in ascending] == list(
        reversed([item["scan_id"] for item in descending])
    )


def test_delete_removes_row_apk_report_and_mobsf_copy(
    client: TestClient,
    session_factory: sessionmaker[Session],
    settings: Settings,
    monkeypatch,
) -> None:
    FakeMobsfClient.instances.clear()
    monkeypatch.setattr(scans_module, "MobsfClient", FakeMobsfClient)
    with session_factory() as session:
        scan = scan_service.create_scan(
            session, sha256="d" * 64, filename="delete-me.apk", size_bytes=10
        )
    scan_id, sha256 = scan.id, scan.sha256
    uploads = Path(settings.upload_dir)
    reports = Path(settings.reports_dir)
    uploads.mkdir(parents=True, exist_ok=True)
    reports.mkdir(parents=True, exist_ok=True)
    (uploads / f"{sha256}.apk").write_bytes(b"apk")
    (reports / f"{scan_id}.json").write_text('{"md5": "mobsf-hash-123"}', encoding="utf-8")

    response = client.delete(f"{LIST_URL}/{scan_id}")

    assert response.status_code == 204
    with session_factory() as session:
        assert session.get(Scan, scan_id) is None
    assert not (uploads / f"{sha256}.apk").exists()
    assert not (reports / f"{scan_id}.json").exists()
    fake = FakeMobsfClient.instances[0]
    assert fake.deleted == ["mobsf-hash-123"]
    assert fake.closed


def test_delete_unknown_scan_returns_404(client: TestClient) -> None:
    response = client.delete(f"{LIST_URL}/does-not-exist")

    assert response.status_code == 404


def test_delete_keeps_apk_shared_by_another_scan(
    client: TestClient,
    session_factory: sessionmaker[Session],
    settings: Settings,
    monkeypatch,
) -> None:
    monkeypatch.setattr(scans_module, "MobsfClient", FakeMobsfClient)
    with session_factory() as session:
        first = scan_service.create_scan(
            session, sha256="e" * 64, filename="one.apk", size_bytes=10
        )
        first.status = ScanStatus.FAILED.value
        session.commit()
        second = scan_service.create_scan(
            session, sha256="e" * 64, filename="two.apk", size_bytes=10
        )
    uploads = Path(settings.upload_dir)
    uploads.mkdir(parents=True, exist_ok=True)
    stored = uploads / f"{'e' * 64}.apk"
    stored.write_bytes(b"apk")

    response = client.delete(f"{LIST_URL}/{second.id}")

    assert response.status_code == 204
    assert stored.exists()
    with session_factory() as session:
        assert session.get(Scan, first.id) is not None
