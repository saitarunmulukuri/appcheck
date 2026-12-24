from datetime import UTC, datetime
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text


def _alembic_config(db_url: str) -> Config:
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    config.set_main_option(
        "script_location",
        str(Path(__file__).resolve().parents[1] / "migrations"),
    )
    config.set_main_option("sqlalchemy.url", db_url)
    return config


def test_alembic_upgrade_head_on_fresh_sqlite(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_path = tmp_path / "fresh.db"
    db_url = f"sqlite:///{db_path.as_posix()}"

    monkeypatch.delenv("DATABASE_URL", raising=False)
    command.upgrade(_alembic_config(db_url), "head")

    engine = create_engine(db_url)
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    assert {"scans", "findings", "alembic_version"} <= tables
    for obsolete in (
        "evidence_imports",
        "custody_events",
        "transactions",
        "transaction_links",
        "rule_settings",
        "fraud_flags",
    ):
        assert obsolete not in tables

    with engine.connect() as connection:
        version = connection.execute(text("SELECT version_num FROM alembic_version")).scalar()
    assert version == "20261224_0009"
    assert {"scan_engines", "scan_permissions", "finding_relationships"} <= tables
    engine.dispose()


def test_upgrade_from_0007_preserves_scans_and_findings(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_path = tmp_path / "existing.db"
    db_url = f"sqlite:///{db_path.as_posix()}"

    monkeypatch.delenv("DATABASE_URL", raising=False)
    config = _alembic_config(db_url)
    command.upgrade(config, "20261219_0007")

    engine = create_engine(db_url)
    now = datetime(2026, 12, 20, 12, 0, tzinfo=UTC)
    with engine.begin() as conn:
        conn.execute(
            text(
                """
                INSERT INTO scans (
                    id, sha256, filename, size_bytes, status, error,
                    application_name, package_name, version_name, version_code,
                    created_at, updated_at
                ) VALUES (
                    :id, :sha256, :filename, :size_bytes, :status, NULL,
                    :app_name, :pkg_name, :ver_name, :ver_code,
                    :created_at, :updated_at
                )
                """
            ),
            {
                "id": "scan-keep-1",
                "sha256": "a" * 64,
                "filename": "sample.apk",
                "size_bytes": 4096,
                "status": "Completed",
                "app_name": "Sample App",
                "pkg_name": "com.example.sample",
                "ver_name": "1.2.3",
                "ver_code": 12,
                "created_at": now,
                "updated_at": now,
            },
        )
        conn.execute(
            text(
                """
                INSERT INTO findings (
                    scan_id, title, description, severity, confidence, category,
                    masvs_category, evidence, file_path, recommendation,
                    verification_status, source
                ) VALUES (
                    :scan_id, :title, :desc, :sev, :conf, :cat,
                    :masvs, :ev, :fp, :rec, :vs, :src
                )
                """
            ),
            {
                "scan_id": "scan-keep-1",
                "title": "Debuggable build",
                "desc": "android:debuggable=true",
                "sev": "High",
                "conf": "High",
                "cat": "manifest",
                "masvs": "MASVS-RESILIENCE-2",
                "ev": "debuggable",
                "fp": "AndroidManifest.xml",
                "rec": "Disable debuggable in release builds.",
                "vs": "automated",
                "src": "mobsf",
            },
        )
        conn.execute(
            text(
                """
                INSERT INTO evidence_imports (
                    id, sha256, original_filename, content_type, size_bytes,
                    status, error, row_count, created_at, updated_at
                ) VALUES (
                    'ev-1', :sha256, 'stmt.csv', 'text/csv', 100,
                    'Completed', NULL, 1, :now, :now
                )
                """
            ),
            {"sha256": "b" * 64, "now": now},
        )

    command.upgrade(config, "head")

    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    assert {"scans", "findings", "alembic_version"} <= tables
    for obsolete in (
        "evidence_imports",
        "custody_events",
        "transactions",
        "transaction_links",
        "rule_settings",
        "fraud_flags",
    ):
        assert obsolete not in tables

    with engine.connect() as conn:
        scan_row = conn.execute(
            text("SELECT id, sha256, filename, status, package_name FROM scans")
        ).one()
        assert tuple(scan_row) == (
            "scan-keep-1",
            "a" * 64,
            "sample.apk",
            "Completed",
            "com.example.sample",
        )
        finding_row = conn.execute(
            text("SELECT scan_id, title, severity, masvs_category, source FROM findings")
        ).one()
        assert tuple(finding_row) == (
            "scan-keep-1",
            "Debuggable build",
            "High",
            "MASVS-RESILIENCE-2",
            "mobsf",
        )
        version = conn.execute(text("SELECT version_num FROM alembic_version")).scalar()
        assert version == "20261224_0009"
    engine.dispose()


def test_upgrade_from_0008_preserves_scans_and_findings_and_downgrades_cleanly(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_path = tmp_path / "upgrade_0009.db"
    db_url = f"sqlite:///{db_path.as_posix()}"

    monkeypatch.delenv("DATABASE_URL", raising=False)
    config = _alembic_config(db_url)
    command.upgrade(config, "20261222_0008")

    engine = create_engine(db_url)
    now = datetime(2026, 12, 23, 15, 0, tzinfo=UTC)
    with engine.begin() as conn:
        conn.execute(
            text(
                """
                INSERT INTO scans (
                    id, sha256, filename, size_bytes, status, error,
                    application_name, package_name, version_name, version_code,
                    created_at, updated_at
                ) VALUES (
                    :id, :sha256, :filename, :size_bytes, :status, NULL,
                    :app_name, :pkg_name, :ver_name, :ver_code,
                    :created_at, :updated_at
                )
                """
            ),
            {
                "id": "scan-keep-8",
                "sha256": "d" * 64,
                "filename": "legacy.apk",
                "size_bytes": 2048,
                "status": "Completed",
                "app_name": "Legacy App",
                "pkg_name": "com.example.legacy",
                "ver_name": "2.0",
                "ver_code": 20,
                "created_at": now,
                "updated_at": now,
            },
        )
        conn.execute(
            text(
                """
                INSERT INTO findings (
                    scan_id, title, description, severity, confidence, category,
                    masvs_category, evidence, file_path, recommendation,
                    verification_status, source
                ) VALUES (
                    'scan-keep-8', 'Cleartext traffic allowed', 'usesCleartextTraffic=true',
                    'High', 'High', 'manifest', 'MASVS-NETWORK-1', 'cleartext',
                    'AndroidManifest.xml', 'Disable cleartext traffic.', 'automated', 'mobsf'
                )
                """
            )
        )

    command.upgrade(config, "head")

    inspector = inspect(engine)
    assert {"scan_engines", "scan_permissions", "finding_relationships"} <= set(
        inspector.get_table_names()
    )
    scan_cols = {col["name"] for col in inspector.get_columns("scans")}
    assert {"risk_score", "risk_grade", "risk_level", "scan_completeness"} <= scan_cols
    finding_cols = {col["name"] for col in inspector.get_columns("findings")}
    assert {
        "source_rule_id",
        "affected_component",
        "affected_class",
        "affected_method",
        "permission_name",
        "fingerprint",
        "contributing_engines_json",
    } <= finding_cols

    with engine.connect() as conn:
        scan_row = conn.execute(
            text("SELECT id, scan_completeness, status FROM scans WHERE id = 'scan-keep-8'")
        ).one()
        assert tuple(scan_row) == ("scan-keep-8", "complete", "Completed")
        finding_row = conn.execute(
            text("SELECT title, severity, source FROM findings WHERE scan_id = 'scan-keep-8'")
        ).one()
        assert tuple(finding_row) == ("Cleartext traffic allowed", "High", "mobsf")

    command.downgrade(config, "20261222_0008")
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    for added in ("scan_engines", "scan_permissions", "finding_relationships"):
        assert added not in tables
    engine.dispose()
