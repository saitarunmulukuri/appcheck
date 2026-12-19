from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(tags=["health"])


class LiveResponse(BaseModel):
    """Response returned when the API process is alive."""

    status: str
    service: str


@router.get("/health/live", response_model=LiveResponse)
async def live() -> LiveResponse:
    """Confirm that the API process can answer requests."""
    return LiveResponse(status="ok", service="payshield-api")
