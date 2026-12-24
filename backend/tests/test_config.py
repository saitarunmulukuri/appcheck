import pytest
from pydantic import ValidationError

from app.core.config import Settings


def test_default_apk_limit_is_300_mib() -> None:
    settings = Settings(_env_file=None)

    assert settings.max_apk_size_bytes == 300 * 1024 * 1024


def test_production_requires_mobsf_key() -> None:
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            environment="production",
            mobsf_api_key="",
            appcheck_api_key="test-only-key",
        )


def test_production_requires_api_key() -> None:
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            environment="production",
            mobsf_api_key="test-only-key",
            appcheck_api_key="",
        )


def test_production_accepts_keys() -> None:
    settings = Settings(
        _env_file=None,
        environment="production",
        mobsf_api_key="test-only-key",
        appcheck_api_key="test-only-key",
    )

    assert settings.mobsf_api_key.get_secret_value() == "test-only-key"
    assert settings.appcheck_api_key.get_secret_value() == "test-only-key"


def test_legacy_payshield_api_key_alias_is_accepted(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("APPCHECK_API_KEY", raising=False)
    monkeypatch.setenv("PAYSHIELD_API_KEY", "legacy-demo-key")

    settings = Settings(_env_file=None)

    assert settings.appcheck_api_key.get_secret_value() == "legacy-demo-key"


def test_config_endpoint_returns_the_upload_limit(client) -> None:
    response = client.get("/api/v1/config")

    assert response.status_code == 200
    assert response.json() == {"max_apk_size_bytes": 300 * 1024 * 1024}


def test_cors_origins_are_split_from_the_setting() -> None:
    settings = Settings(
        _env_file=None,
        cors_origins="http://localhost:5173, https://example.vercel.app ,",
    )

    assert settings.allowed_origins == [
        "http://localhost:5173",
        "https://example.vercel.app",
    ]


def test_plain_postgres_urls_use_psycopg() -> None:
    from app.database.session import create_engine_for_url

    engine = create_engine_for_url("postgresql://user:pass@localhost:5432/demo")

    assert str(engine.url).startswith("postgresql+psycopg://")
    engine.dispose()


def test_settings_normalise_plain_postgres_urls() -> None:
    settings = Settings(_env_file=None, database_url="postgresql://user:pass@host:5432/demo")

    assert settings.database_url == "postgresql+psycopg://user:pass@host:5432/demo"
