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
