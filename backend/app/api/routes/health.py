from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.database.session import get_db
from app.services.readiness import collect_readiness

router = APIRouter(tags=["health"])


class LiveResponse(BaseModel):
    """Response returned when the API process is alive."""

    status: str
    service: str


@router.get("/health/live", response_model=LiveResponse)
async def live() -> LiveResponse:
    """Confirm that the API process can answer requests."""
    return LiveResponse(status="ok", service="payshield-api")


@router.get("/health/ready")
def ready(
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> dict[str, object]:
    """Confirm that the database, Redis and MobSF are reachable."""
    checks = collect_readiness(db, settings)
    if any(value != "ok" for value in checks.values()):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"status": "unavailable", "checks": checks},
        )
    return {"status": "ready", "checks": checks}
