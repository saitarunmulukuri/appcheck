import json
import re
from collections.abc import Iterator
from threading import BoundedSemaphore
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.routes.scans import list_findings
from app.core.config import Settings, get_settings
from app.database.session import get_db
from app.models.scan import Scan
from app.models.scan_status import ScanStatus

router = APIRouter(tags=["assistant"])
capacity = BoundedSemaphore(2)
MAX_FINDINGS_CONTEXT = 10
SYSTEM_PROMPT = (
    "You are AppCheck Assistant, a concise defensive Android security guide. "
    "Use ONLY the listed items. Explain in plain English with 2-4 short bullets "
    "telling a normal person what matters and what to do first. Cite #ID or "
    "permission names. Risk score is 0 (safest) to 100 (highest risk). "
    "Never invent facts, claim confirmed malware, or give exploit steps."
)
_HASH_REF_RE = re.compile(r"#(\d+)\b")


class Question(BaseModel):
    question: str = Field(min_length=1, max_length=400)
    scan_id: str | None = Field(default=None, max_length=36)
    permissions: list[Annotated[str, Field(pattern=r"^[A-Z_0-9]{1,80}$")]] = Field(
        default_factory=list, max_length=100
    )


@router.get("/assistant/status")
def assistant_status(
    settings: Annotated[Settings, Depends(get_settings)],
) -> dict[str, Any]:
    """Report whether the configured Ollama service and model are reachable."""
    try:
        with httpx.Client(trust_env=False, timeout=5.0) as client:
            response = client.get(settings.ollama_origin + "/api/tags")
            response.raise_for_status()
            payload = response.json()
    except (httpx.HTTPError, ValueError):
        return {
            "available": False,
            "model": settings.ollama_model,
            "model_installed": False,
            "message": (
                "Ollama is offline or unreachable from this server. "
                "Start Ollama locally (ollama serve) or configure OLLAMA_ORIGIN on the server."
            ),
        }

    models = payload.get("models") if isinstance(payload, dict) else []
    names = [
        str(item.get("name", ""))
        for item in (models if isinstance(models, list) else [])
        if isinstance(item, dict)
    ]
    target = settings.ollama_model
    installed = any(name == target or name.startswith(target + ":") for name in names)
    if not installed:
        return {
            "available": True,
            "model": target,
            "model_installed": False,
            "message": f"Ollama is running, but model '{target}' is not pulled yet.",
        }
    return {
        "available": True,
        "model": target,
        "model_installed": True,
        "message": f"Ollama ready ({target}).",
    }


def _normalise_ids(raw_ids: object, records: dict[str, Any], is_scan: bool) -> list[str]:
    if not isinstance(raw_ids, list):
        return []
    perm_to_key = (
        {}
        if is_scan
        else {str(val[0]).upper(): k for k, val in records.items() if isinstance(val, list) and val}
    )
    matched: list[str] = []
    seen: set[str] = set()
    for item in raw_ids:
        token = str(item).strip().lstrip("#")
        if token in records and token not in seen:
            matched.append(token)
            seen.add(token)
        elif not is_scan and token.upper() in perm_to_key:
            key = perm_to_key[token.upper()]
            if key not in seen:
                matched.append(key)
                seen.add(key)
    return matched


def _extract_reply_and_ids(
    raw_content: str, records: dict[str, Any], is_scan: bool
) -> tuple[str, list[str]]:
    text = raw_content.strip()
    if text.startswith("```"):
        text = text.strip("`")
        if text.lower().startswith("json"):
            text = text[4:].strip()
    if text.startswith("{"):
        try:
            parsed = json.loads(text)
            if isinstance(parsed, dict) and isinstance(parsed.get("answer"), str):
                answer_text = parsed["answer"].strip()
                ids = _normalise_ids(parsed.get("ids"), records, is_scan)
                return answer_text, ids
        except json.JSONDecodeError:
            pass
    if is_scan:
        ids = _normalise_ids(_HASH_REF_RE.findall(text), records, True)
    else:
        upper = text.upper()
        ids = [
            k
            for k, val in records.items()
            if isinstance(val, list) and val and str(val[0]).upper() in upper
        ]
    return raw_content.strip(), ids


def _format_scope(
    model: str, scope: str, ids: list[str], records: dict[str, Any], is_scan: bool
) -> str:
    if not ids:
        return f"{model} · {scope}"
    refs = ", ".join(("#" + i if is_scan else str(records[i][0])) for i in ids[:6])
    return f"{model} · {scope} · {refs}"


def _build_context(body: Question, db: Session) -> tuple[dict[str, Any], str, str, bool]:
    if body.scan_id:
        scan = db.get(Scan, body.scan_id)
        if not scan or scan.status not in {ScanStatus.COMPLETED.value, ScanStatus.PARTIAL.value}:
            raise HTTPException(409, "Open a completed scan first.")
        page = list_findings(body.scan_id, db, None, 1, MAX_FINDINGS_CONTEXT)
        records: dict[str, Any] = {str(f.id): [f.severity, f.title[:70]] for f in page.items}
        counts = ", ".join(f"{k} {v}" for k, v in (page.severity_counts or {}).items() if v)
        lines = [f"#{f.id} [{f.severity}] {f.title[:70]}" for f in page.items]
        header = f"Findings ({page.total} total{f': {counts}' if counts else ''}):"
        prompt = f"{header}\n" + "\n".join(lines) + f"\n\nQuestion: {body.question.strip()}"
        scope = f"Top {len(records)} of {page.total} static findings"
        return records, scope, prompt, True

    records = {str(i): [key] for i, key in enumerate(body.permissions[:30], 1)}
    perms = ", ".join(body.permissions[:30])
    prompt = f"Granted/declared permissions: {perms}\n\nQuestion: {body.question.strip()}"
    scope = "Selected Android permission declarations only"
    return records, scope, prompt, False


def _ollama_payload(settings: Settings, prompt: str, *, stream: bool) -> dict[str, Any]:
    return {
        "model": settings.ollama_model,
        "stream": stream,
        "keep_alive": "30m",
        # Lean CPU-friendly defaults for small cloud VMs (no GPU).
        "options": {"temperature": 0, "num_predict": 160, "num_ctx": 1024},
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
    }


@router.post("/assistant")
def answer(
    body: Question,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> dict[str, str]:
    if not body.question.strip():
        raise HTTPException(422, "Enter a question.")
    records, scope, prompt, is_scan = _build_context(body, db)
    if not records:
        return {"answer": "No findings supplied. Safety cannot be determined.", "scope": scope}
    if not capacity.acquire(blocking=False):
        raise HTTPException(429, "Assistant busy. Try again shortly.")
    try:
        with httpx.Client(trust_env=False, timeout=120) as client:
            response = client.post(
                settings.ollama_origin + "/api/chat",
                json=_ollama_payload(settings, prompt, stream=False),
            )
            if response.status_code == 404:
                raise HTTPException(
                    503,
                    f"Model '{settings.ollama_model}' is not downloaded in Ollama yet. "
                    f"Pull it on the server with: ollama pull {settings.ollama_model}",
                )
            response.raise_for_status()
            payload = response.json()
            raw_content = str(payload["message"]["content"])
            message, ids = _extract_reply_and_ids(raw_content, records, is_scan)
            if not message:
                raise ValueError("Empty assistant answer")
            return {
                "answer": message,
                "scope": _format_scope(settings.ollama_model, scope, ids, records, is_scan),
            }
    except HTTPException:
        raise
    except httpx.TimeoutException as exc:
        raise HTTPException(
            503,
            "Ollama took too long to respond on this server. Please retry in a moment.",
        ) from exc
    except httpx.ConnectError as exc:
        raise HTTPException(
            503,
            "Ollama is not reachable from this server. Start Ollama (ollama serve) or configure "
            "OLLAMA_ORIGIN in your server environment.",
        ) from exc
    except (httpx.HTTPError, KeyError, TypeError, ValueError) as exc:
        raise HTTPException(
            503, "Ollama did not return a usable answer. Check the model or retry."
        ) from exc
    finally:
        capacity.release()


@router.post("/assistant/stream")
def answer_stream(
    body: Question,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> StreamingResponse:
    if not body.question.strip():
        raise HTTPException(422, "Enter a question.")
    records, scope, prompt, is_scan = _build_context(body, db)
    if not records:

        def _empty() -> Iterator[str]:
            yield (
                json.dumps(
                    {
                        "delta": "No findings supplied. Safety cannot be determined.",
                        "done": True,
                        "scope": scope,
                    }
                )
                + "\n"
            )

        return StreamingResponse(_empty(), media_type="application/x-ndjson")

    if not capacity.acquire(blocking=False):
        raise HTTPException(429, "Assistant busy. Try again shortly.")

    def _stream() -> Iterator[str]:
        chunks: list[str] = []
        try:
            with httpx.Client(trust_env=False, timeout=120) as client:
                with client.stream(
                    "POST",
                    settings.ollama_origin + "/api/chat",
                    json=_ollama_payload(settings, prompt, stream=True),
                ) as response:
                    if response.status_code == 404:
                        msg = (
                            f"Model '{settings.ollama_model}' is not downloaded in Ollama yet. "
                            f"Pull it on the server with: ollama pull {settings.ollama_model}"
                        )
                        yield json.dumps({"error": msg}) + "\n"
                        return
                    response.raise_for_status()
                    for line in response.iter_lines():
                        if not line:
                            continue
                        try:
                            event = json.loads(line)
                        except json.JSONDecodeError:
                            continue
                        delta = str((event.get("message") or {}).get("content") or "")
                        if delta:
                            chunks.append(delta)
                            yield json.dumps({"delta": delta}) + "\n"
                        if event.get("done"):
                            break
            full = "".join(chunks).strip()
            if not full:
                yield (
                    json.dumps({"error": "Ollama did not return a usable answer. Please retry."})
                    + "\n"
                )
                return
            _, ids = _extract_reply_and_ids(full, records, is_scan)
            final_scope = _format_scope(settings.ollama_model, scope, ids, records, is_scan)
            yield json.dumps({"done": True, "scope": final_scope}) + "\n"
        except httpx.TimeoutException:
            yield (
                json.dumps(
                    {
                        "error": (
                            "Ollama took too long to respond on this server. "
                            "Please retry in a moment."
                        )
                    }
                )
                + "\n"
            )
        except httpx.ConnectError:
            yield (
                json.dumps(
                    {
                        "error": (
                            "Ollama is not reachable from this server. Start Ollama "
                            "(ollama serve) or configure OLLAMA_ORIGIN in your server environment."
                        )
                    }
                )
                + "\n"
            )
        except (httpx.HTTPError, KeyError, TypeError, ValueError):
            yield (
                json.dumps(
                    {"error": "Ollama did not return a usable answer. Check the model or retry."}
                )
                + "\n"
            )
        finally:
            capacity.release()

    return StreamingResponse(
        _stream(),
        media_type="application/x-ndjson",
        headers={"X-Accel-Buffering": "no", "Cache-Control": "no-cache"},
    )
