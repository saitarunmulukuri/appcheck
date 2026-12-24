import httpx
from redis import Redis
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.scanners.quark.rule_analyser import resolve_rules_dir

CHECK_TIMEOUT_SECONDS = 3.0


def check_database(session: Session) -> bool:
    """Return True when the database answers a trivial query."""
    try:
        session.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


def check_redis(redis_url: str) -> bool:
    """Return True when Redis answers PING."""
    client = None
    try:
        client = Redis.from_url(
            redis_url,
            socket_timeout=CHECK_TIMEOUT_SECONDS,
            socket_connect_timeout=CHECK_TIMEOUT_SECONDS,
        )
        return bool(client.ping())
    except Exception:
        return False
    finally:
        if client is not None:
            # redis-py's close() is not fully typed.
            client.close()  # type: ignore[no-untyped-call]


def check_mobsf(base_url: str, api_key: str) -> bool:
    """Return True when the MobSF API accepts the configured key."""
    try:
        response = httpx.get(
            f"{base_url.rstrip('/')}/api/v1/scans",
            headers={"Authorization": api_key},
            params={"page": 1, "page_size": 1},
            timeout=CHECK_TIMEOUT_SECONDS,
        )
        return response.status_code == 200
    except Exception:
        return False


def check_androguard() -> bool:
    """Return True when Androguard can be imported cleanly."""
    try:
        import androguard  # noqa: F401
    except Exception:
        return False
    return True


def check_quark(rules_dir: str = "") -> bool:
    """Return True when Quark Engine and its rule dataset directory are available."""
    try:
        return resolve_rules_dir(rules_dir) is not None
    except Exception:
        return False


def collect_engine_availability(settings: Settings) -> dict[str, str]:
    """Report per-engine readiness for static analysis engines."""
    return {
        "mobsf": (
            "ok"
            if check_mobsf(settings.mobsf_base_url, settings.mobsf_api_key.get_secret_value())
            else "unavailable"
        ),
        "androguard": "ok" if check_androguard() else "unavailable",
        "quark": "ok" if check_quark(settings.quark_rules_dir) else "unavailable",
    }


def collect_readiness(session: Session, settings: Settings) -> dict[str, str]:
    """Report each dependency as ok or unavailable (never includes secrets)."""
    return {
        "database": "ok" if check_database(session) else "unavailable",
        "redis": "ok" if check_redis(settings.redis_url) else "unavailable",
        "mobsf": (
            "ok"
            if check_mobsf(settings.mobsf_base_url, settings.mobsf_api_key.get_secret_value())
            else "unavailable"
        ),
    }
