import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.api.routes import assistant as assistant_route
from app.core.config import Settings


def test_ollama_origin_validation() -> None:
    assert (
        Settings(ollama_origin="http://127.0.0.1:11434").ollama_origin == "http://127.0.0.1:11434"
    )
    assert (
        Settings(ollama_origin="http://host.docker.internal:11434").ollama_origin
        == "http://host.docker.internal:11434"
    )
    assert Settings(ollama_origin="http://ollama:11434").ollama_origin == "http://ollama:11434"
    assert (
        Settings(ollama_origin="https://ollama.example.com/").ollama_origin
        == "https://ollama.example.com"
    )
    with pytest.raises(ValueError):
        Settings(ollama_origin="http://evil.example.com:11434")
    with pytest.raises(ValueError):
        Settings(ollama_origin="https://ollama.example.com/api/chat")


def test_assistant_status_online_and_offline(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    real_client = httpx.Client

    class OnlineTransport(httpx.BaseTransport):
        def handle_request(self, request: httpx.Request) -> httpx.Response:
            return httpx.Response(
                200,
                json={"models": [{"name": "qwen2.5-coder:3b"}]},
            )

    class OfflineTransport(httpx.BaseTransport):
        def handle_request(self, request: httpx.Request) -> httpx.Response:
            raise httpx.ConnectError("connection refused")

    monkeypatch.setattr(
        assistant_route.httpx,
        "Client",
        lambda **kwargs: real_client(transport=OnlineTransport(), **kwargs),
    )
    online = client.get("/api/v1/assistant/status")
    assert online.status_code == 200
    assert online.json()["available"] is True
    assert online.json()["model_installed"] is True

    monkeypatch.setattr(
        assistant_route.httpx,
        "Client",
        lambda **kwargs: real_client(transport=OfflineTransport(), **kwargs),
    )
    offline = client.get("/api/v1/assistant/status")
    assert offline.status_code == 200
    assert offline.json()["available"] is False

    class EmptyModelsTransport(httpx.BaseTransport):
        def handle_request(self, request: httpx.Request) -> httpx.Response:
            return httpx.Response(200, json={"models": []})

    monkeypatch.setattr(
        assistant_route.httpx,
        "Client",
        lambda **kwargs: real_client(transport=EmptyModelsTransport(), **kwargs),
    )
    empty = client.get("/api/v1/assistant/status")
    assert empty.status_code == 200
    assert empty.json()["available"] is True
    assert empty.json()["model_installed"] is False


def test_assistant_handles_missing_model_and_small_model_formatting(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    real_client = httpx.Client

    class MissingModelTransport(httpx.BaseTransport):
        def handle_request(self, request: httpx.Request) -> httpx.Response:
            return httpx.Response(404, json={"error": "model not found"})

    monkeypatch.setattr(
        assistant_route.httpx,
        "Client",
        lambda **kwargs: real_client(transport=MissingModelTransport(), **kwargs),
    )
    missing = client.post(
        "/api/v1/assistant",
        json={"question": "Explain?", "permissions": ["CAMERA"]},
    )
    assert missing.status_code == 503
    assert "not downloaded" in missing.json()["detail"].lower()

    class LooseJsonTransport(httpx.BaseTransport):
        def handle_request(self, request: httpx.Request) -> httpx.Response:
            return httpx.Response(
                200,
                json={
                    "message": {
                        "content": json.dumps(
                            {"answer": "Review camera access in settings.", "ids": ["CAMERA"]}
                        )
                    }
                },
            )

    monkeypatch.setattr(
        assistant_route.httpx,
        "Client",
        lambda **kwargs: real_client(transport=LooseJsonTransport(), **kwargs),
    )
    loose = client.post(
        "/api/v1/assistant",
        json={"question": "What to review?", "permissions": ["CAMERA"]},
    )
    assert loose.status_code == 200
    assert "CAMERA" in loose.json()["scope"]

    class PlainTextTransport(httpx.BaseTransport):
        def handle_request(self, request: httpx.Request) -> httpx.Response:
            return httpx.Response(
                200,
                json={"message": {"content": "Start by reviewing camera permission."}},
            )

    monkeypatch.setattr(
        assistant_route.httpx,
        "Client",
        lambda **kwargs: real_client(transport=PlainTextTransport(), **kwargs),
    )
    plain = client.post(
        "/api/v1/assistant",
        json={"question": "What to review?", "permissions": ["CAMERA"]},
    )
    assert plain.status_code == 200
    assert "camera permission" in plain.json()["answer"].lower()


def test_assistant_returns_grounded_guidance(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    real_client = httpx.Client

    class ChatTransport(httpx.BaseTransport):
        def handle_request(self, request: httpx.Request) -> httpx.Response:
            payload = {
                "message": {
                    "content": json.dumps(
                        {
                            "answer": "Review CAMERA first since it allows capturing photos/video.",
                            "ids": ["1"],
                        }
                    )
                }
            }
            return httpx.Response(200, json=payload)

    monkeypatch.setattr(
        assistant_route.httpx,
        "Client",
        lambda **kwargs: real_client(transport=ChatTransport(), **kwargs),
    )
    res = client.post(
        "/api/v1/assistant",
        json={"question": "Which permission matters most?", "permissions": ["CAMERA"]},
    )
    assert res.status_code == 200
    body = res.json()
    assert "CAMERA" in body["answer"]
    assert "CAMERA" in body["scope"]
