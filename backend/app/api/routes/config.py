from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.core.config import Settings, get_settings

router = APIRouter(tags=["config"])


class PublicConfig(BaseModel):
    """Non-secret configuration the frontend may read."""

    max_apk_size_bytes: int


@router.get("", response_model=PublicConfig)
def read_config(
    settings: Annotated[Settings, Depends(get_settings)],
) -> PublicConfig:
    """Return the configured APK upload limit (nothing secret)."""
    return PublicConfig(max_apk_size_bytes=settings.max_apk_size_bytes)
