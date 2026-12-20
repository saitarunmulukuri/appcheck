from functools import lru_cache
from typing import Literal, Self

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration loaded from environment variables or .env."""

    app_name: str = "PayShield"
    environment: Literal["development", "test", "production"] = "development"
    api_v1_prefix: str = "/api/v1"
    cors_origins: str = "http://localhost:5173"
    database_url: str = "sqlite:///./data/payshield.db"
    sqlite_busy_timeout_ms: int = Field(default=10000, gt=0)
    sync_fallback: bool = False
    upload_dir: str = "./uploads"
    reports_dir: str = "./reports"
    evidence_dir: str = "./evidence"
    redis_url: str = "redis://localhost:6379/0"
    mobsf_base_url: str = "http://mobsf:8000"
    mobsf_api_key: SecretStr = SecretStr("")
    payshield_api_key: SecretStr = SecretStr("")

    max_apk_size_bytes: int = Field(default=300 * 1024 * 1024, gt=0)
    max_zip_entries: int = Field(default=20_000, gt=0)
    max_zip_uncompressed_bytes: int = Field(default=500 * 1024 * 1024, gt=0)

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def allowed_origins(self) -> list[str]:
        """The CORS origins, split from the comma-separated setting."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @field_validator("database_url")
    @classmethod
    def use_psycopg_driver(cls, value: str) -> str:
        """Hosting providers hand out plain postgresql:// URLs; use psycopg 3."""
        if value.startswith("postgresql://"):
            return value.replace("postgresql://", "postgresql+psycopg://", 1)
        return value

    @model_validator(mode="after")
    def require_keys_in_production(self) -> Self:
        """Fail closed when production is started without required secrets."""
        if self.environment == "production":
            if not self.mobsf_api_key.get_secret_value():
                raise ValueError("MOBSF_API_KEY is required in production")
            if not self.payshield_api_key.get_secret_value():
                raise ValueError("PAYSHIELD_API_KEY is required in production")
        return self


@lru_cache
def get_settings() -> Settings:
    """Return the process-wide settings object."""
    return Settings()
