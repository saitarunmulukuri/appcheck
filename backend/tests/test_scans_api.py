import hashlib
from collections.abc import Callable
from datetime import datetime
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.models.scan import Scan
from app.models.scan_status import ScanStatus

UPLOAD_URL = "/api/v1/scans"
APK_MEDIA_TYPE = "application/vnd.android.package-archive"


def upload(
    client: TestClient,
    content: bytes,
    filename: str = "sample.apk",
) -> object:
    return client.post(
        UPLOAD_URL,
        files={"file": (filename, content, APK_MEDIA_TYPE)},
    )


def test_valid_apk_upload_returns_202_queued(
    client: TestClient, make_apk: Callable[..., bytes]
) -> None:
    content = make_apk()

    response = upload(client, content)

    assert response.status_code == 202
    body = response.json()
    assert body["status"] == ScanStatus.QUEUED.value
    assert body["filename"] == "sample.apk"
    assert body["size_bytes"] == len(content)
    assert body["scan_id"]
    assert body["created_at"] and body["updated_at"]
    datetime.fromisoformat(body["created_at"])


def test_sha256_matches_independent_calculation(
    client: TestClient, make_apk: Callable[..., bytes]
) -> None:
    content = make_apk()

    response = upload(client, content)

    assert response.json()["sha256"] == hashlib.sha256(content).hexdigest()


def test_uploaded_apk_is_stored_by_hash(
    client: TestClient, settings: Settings, make_apk: Callable[..., bytes]
) -> None:
    content = make_apk()

    upload(client, content)

    stored = Path(settings.upload_dir) / f"{hashlib.sha256(content).hexdigest()}.apk"
    assert stored.read_bytes() == content


def test_get_scan_returns_status_and_timestamps(
    client: TestClient, make_apk: Callable[..., bytes]
) -> None:
    scan_id = upload(client, make_apk()).json()["scan_id"]

    response = client.get(f"{UPLOAD_URL}/{scan_id}")

    assert response.status_code == 200
    body = response.json()
    assert body["scan_id"] == scan_id
    assert body["status"] == ScanStatus.QUEUED.value
    assert datetime.fromisoformat(body["created_at"])
    assert datetime.fromisoformat(body["updated_at"])


def test_unknown_scan_id_returns_404(client: TestClient) -> None:
    response = client.get(f"{UPLOAD_URL}/does-not-exist")

    assert response.status_code == 404


def test_wrong_extension_returns_415(client: TestClient, make_apk: Callable[..., bytes]) -> None:
    response = upload(client, make_apk(), filename="sample.txt")

    assert response.status_code == 415


def test_empty_file_returns_422(client: TestClient) -> None:
    response = upload(client, b"")

    assert response.status_code == 422


def test_non_zip_returns_422(client: TestClient) -> None:
    response = upload(client, b"this is definitely not a zip archive")

    assert response.status_code == 422


def test_corrupt_zip_returns_422(
    client: TestClient,
    make_apk: Callable[..., bytes],
    corrupt_zip: Callable[[bytes], bytes],
) -> None:
    response = upload(client, corrupt_zip(make_apk()))

    assert response.status_code == 422


def test_missing_manifest_returns_422(client: TestClient, make_apk: Callable[..., bytes]) -> None:
    response = upload(client, make_apk(manifest=False))

    assert response.status_code == 422


def test_encrypted_archive_returns_422(client: TestClient, encrypted_apk: bytes) -> None:
    response = upload(client, encrypted_apk)

    assert response.status_code == 422


def test_oversized_upload_returns_413(
    client: TestClient, settings: Settings, make_apk: Callable[..., bytes]
) -> None:
    settings.max_apk_size_bytes = 100

    response = upload(client, make_apk())

    assert response.status_code == 413


def test_too_many_entries_returns_422(
    client: TestClient, settings: Settings, make_apk: Callable[..., bytes]
) -> None:
    settings.max_zip_entries = 3

    response = upload(client, make_apk(entries={"assets/a.txt": b"a", "assets/b.txt": b"b"}))

    assert response.status_code == 422


def test_oversized_uncompressed_size_returns_422(
    client: TestClient, settings: Settings, make_apk: Callable[..., bytes]
) -> None:
    settings.max_zip_uncompressed_bytes = 100

    response = upload(client, make_apk(entries={"assets/big.bin": b"\x00" * 1024}))

    assert response.status_code == 422


def test_path_traversal_upload_filename_returns_422(
    client: TestClient, make_apk: Callable[..., bytes]
) -> None:
    response = upload(client, make_apk(), filename="../evil.apk")

    assert response.status_code == 422


def test_path_traversal_zip_entry_returns_422(
    client: TestClient, make_apk: Callable[..., bytes]
) -> None:
    response = upload(client, make_apk(entries={"../evil.sh": b"rm"}))

    assert response.status_code == 422


def test_duplicate_apk_returns_409_with_existing_scan_id(
    client: TestClient, make_apk: Callable[..., bytes]
) -> None:
    content = make_apk()
    first = upload(client, content).json()

    second = upload(client, content)

    assert second.status_code == 409
    detail = second.json()["detail"]
    assert detail["scan_id"] == first["scan_id"]
    assert detail["status"] == ScanStatus.QUEUED.value


def test_retry_allowed_after_failed_scan(
    client: TestClient,
    session_factory: sessionmaker[Session],
    make_apk: Callable[..., bytes],
) -> None:
    content = make_apk()
    first = upload(client, content).json()
    with session_factory() as session:
        scan = session.get(Scan, first["scan_id"])
        assert scan is not None
        scan.status = ScanStatus.FAILED.value
        session.commit()

    second = upload(client, content)

    assert second.status_code == 202
    assert second.json()["scan_id"] != first["scan_id"]


def test_failed_scan_exposes_its_error_reason(
    client: TestClient,
    session_factory: sessionmaker[Session],
    make_apk: Callable[..., bytes],
) -> None:
    created = upload(client, make_apk()).json()
    with session_factory() as session:
        scan = session.get(Scan, created["scan_id"])
        assert scan is not None
        scan.status = ScanStatus.FAILED.value
        scan.error = "ConnectError: the scanner did not answer"
        session.commit()

    response = client.get(f"/api/v1/scans/{created['scan_id']}")

    assert response.status_code == 200
    assert response.json()["status"] == "Failed"
    assert response.json()["error"] == "ConnectError: the scanner did not answer"


def test_rejected_upload_leaves_no_partial_files(
    client: TestClient, settings: Settings, make_apk: Callable[..., bytes]
) -> None:
    upload(client, make_apk(manifest=False))

    assert list(Path(settings.upload_dir).glob("*.part")) == []


def test_sqlite_uses_wal_and_busy_timeout(engine: Engine) -> None:
    with engine.connect() as connection:
        assert connection.exec_driver_sql("PRAGMA journal_mode").scalar() == "wal"
        assert connection.exec_driver_sql("PRAGMA busy_timeout").scalar() == 10000
