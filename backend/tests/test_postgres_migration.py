import os
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text

POSTGRES_URL = os.environ.get("PAYSHIELD_TEST_POSTGRES_URL")


@pytest.mark.skipif(not POSTGRES_URL, reason="PAYSHIELD_TEST_POSTGRES_URL is not set")
def test_alembic_upgrade_head_on_fresh_postgres(monkeypatch: pytest.MonkeyPatch) -> None:
    assert POSTGRES_URL
    engine = create_engine(POSTGRES_URL)
    with engine.begin() as connection:
        connection.exec_driver_sql("DROP SCHEMA public CASCADE")
        connection.exec_driver_sql("CREATE SCHEMA public")

    monkeypatch.delenv("DATABASE_URL", raising=False)
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    config.set_main_option(
        "script_location",
        str(Path(__file__).resolve().parents[1] / "migrations"),
    )
    config.set_main_option("sqlalchemy.url", POSTGRES_URL)

    command.upgrade(config, "head")

    inspector = inspect(engine)
    columns = {column["name"] for column in inspector.get_columns("scans")}
    assert {"id", "sha256", "status", "application_name", "package_name"} <= columns
    with engine.connect() as connection:
        version = connection.execute(text("SELECT version_num FROM alembic_version")).scalar()
    assert version == "20261219_0002"

    with engine.begin() as connection:
        connection.exec_driver_sql("DROP SCHEMA public CASCADE")
        connection.exec_driver_sql("CREATE SCHEMA public")
    engine.dispose()
