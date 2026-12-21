from pydantic import BaseModel

from app.schemas.scan import ScanResponse


class AppOverviewResponse(BaseModel):
    """One application grouped by package name, newest scan first."""

    key: str
    name: str
    package_name: str | None
    latest_scan: ScanResponse
    scan_count: int
    latest_completed_scan: ScanResponse | None
    risk_level: str | None
    severity_counts: dict[str, int]


class EvidenceOverviewResponse(BaseModel):
    """Small, non-sensitive totals for the transaction evidence module."""

    imports: int
    transactions: int
    indicators: int


class OverviewResponse(BaseModel):
    """Dashboard totals computed from real stored rows."""

    scans_total: int
    scans_completed: int
    scans_active: int
    scans_failed: int
    apps_total: int
    severity_counts: dict[str, int]
    recent_scans: list[ScanResponse]
    apps: list[AppOverviewResponse]
    evidence: EvidenceOverviewResponse
