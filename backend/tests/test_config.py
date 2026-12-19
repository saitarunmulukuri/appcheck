import pytest
from pydantic import ValidationError

from app.core.config import Settings


def test_default_apk_limit_is_300_mib() -> None:
    settings = Settings(_env_file=None)

    assert settings.max_apk_size_bytes == 300 * 1024 * 1024


def test_production_requires_mobsf_key() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, environment="production", mobsf_api_key="")


def test_production_accepts_a_mobsf_key() -> None:
    settings = Settings(
        _env_file=None,
        environment="production",
        mobsf_api_key="test-only-key",
    )

    assert settings.mobsf_api_key.get_secret_value() == "test-only-key"
