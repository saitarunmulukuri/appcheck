from hmac import compare_digest
from typing import Annotated

from fastapi import Depends, Header, HTTPException, status

from app.core.config import Settings, get_settings

API_KEY_HEADER = "X-API-Key"


def require_api_key(
    settings: Annotated[Settings, Depends(get_settings)],
    x_api_key: Annotated[str | None, Header(alias=API_KEY_HEADER)] = None,
) -> None:
    """Require the shared API key on every /api/v1 route.

    An empty configured key means auth is disabled, which is only allowed
    outside production (the settings validator enforces the production case).
    """
    expected = settings.payshield_api_key.get_secret_value()
    if not expected:
        return
    if x_api_key is None or not compare_digest(x_api_key, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing API key",
            headers={"WWW-Authenticate": API_KEY_HEADER},
        )
