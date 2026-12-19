from collections.abc import Iterator
from typing import Any

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings


def _sqlite_pragmas(busy_timeout_ms: int) -> Any:
    """Return a connect listener that enables WAL and a busy timeout."""

    def set_pragmas(dbapi_connection: Any, _connection_record: Any) -> None:
        cursor = dbapi_connection.cursor()
        try:
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute(f"PRAGMA busy_timeout={busy_timeout_ms}")
            cursor.execute("PRAGMA foreign_keys=ON")
        finally:
            cursor.close()

    return set_pragmas


def create_engine_for_url(url: str, *, busy_timeout_ms: int = 5000) -> Engine:
    """Create an engine, applying WAL mode and a busy timeout for SQLite."""
    if url.startswith("postgresql://"):
        # Hosting providers hand out plain postgres:// URLs; use psycopg 3.
        url = url.replace("postgresql://", "postgresql+psycopg://", 1)
    connect_args: dict[str, Any] = {}
    if url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    engine = create_engine(url, connect_args=connect_args)
    if url.startswith("sqlite"):
        event.listen(engine, "connect", _sqlite_pragmas(busy_timeout_ms))
    return engine


_settings = get_settings()
engine = create_engine_for_url(
    _settings.database_url,
    busy_timeout_ms=_settings.sqlite_busy_timeout_ms,
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    """FastAPI dependency that yields a database session."""
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()
