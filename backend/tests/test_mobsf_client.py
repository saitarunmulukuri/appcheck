from collections.abc import Callable
from pathlib import Path

import httpx
import pytest

from app.services.mobsf_client import MobsfClient, MobsfError

API_KEY = "test-key"


def make_client(handler: Callable[[httpx.Request], httpx.Response]) -> MobsfClient:
    return MobsfClient(
        "http://mobsf:8000/",
        API_KEY,
        transport=httpx.MockTransport(handler),
    )


def test_upload_sends_key_and_returns_hash(tmp_path: Path) -> None:
    apk = tmp_path / "app.apk"
    apk.write_bytes(b"data")
    seen: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["auth"] = request.headers["Authorization"]
        seen["path"] = request.url.path
        seen["method"] = request.method
        return httpx.Response(200, json={"hash": "abc123"})

    with make_client(handler) as client:
        assert client.upload_apk(apk) == "abc123"

    assert seen == {"auth": API_KEY, "path": "/api/v1/upload", "method": "POST"}


def test_upload_without_hash_raises(tmp_path: Path) -> None:
    apk = tmp_path / "app.apk"
    apk.write_bytes(b"data")

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"scan_type": "apk"})

    with make_client(handler) as client, pytest.raises(MobsfError, match="hash"):
        client.upload_apk(apk)


def test_scan_and_report_use_authorization_header() -> None:
    calls: list[tuple[str, str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append((request.url.path, request.headers["Authorization"]))
        if request.url.path == "/api/v1/scan":
            return httpx.Response(200, json={"ok": True})
        return httpx.Response(200, text='{"app_name": "demo"}')

    with make_client(handler) as client:
        client.start_scan("abc123")
        report = client.fetch_json_report("abc123")

    assert report == '{"app_name": "demo"}'
    assert calls == [
        ("/api/v1/scan", API_KEY),
        ("/api/v1/report_json", API_KEY),
    ]


def test_http_error_raises_without_leaking_key() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, json={"error": "unauthorized"})

    with make_client(handler) as client:
        with pytest.raises(MobsfError) as excinfo:
            client.start_scan("abc123")

    message = str(excinfo.value)
    assert "401" in message
    assert API_KEY not in message


def test_invalid_report_json_raises() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text="not json")

    with make_client(handler) as client, pytest.raises(MobsfError, match="valid JSON"):
        client.fetch_json_report("abc123")
