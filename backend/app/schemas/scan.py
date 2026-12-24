from datetime import datetime

from pydantic import BaseModel, Field

from app.models.scan import Scan

SEVERITY_LEVELS = ("Critical", "High", "Medium", "Low", "Info")


def empty_severity_counts() -> dict[str, int]:
    """Return a zeroed severity counter with the five documented levels."""
    return {level: 0 for level in SEVERITY_LEVELS}


class ScanResponse(BaseModel):
    """AppCheck's public view of a scan; never includes MobSF credentials."""

    scan_id: str
    sha256: str
    filename: str
    size_bytes: int
    status: str
    application_name: str | None
    package_name: str | None
    version_name: str | None
    version_code: int | None
    risk_score: int | None = None
    risk_grade: str | None = None
    risk_level: str | None = None
    scan_completeness: str = "complete"
    created_at: datetime
    updated_at: datetime
    # Human-readable reason when the scan failed; null otherwise.
    error: str | None = None
    severity_counts: dict[str, int] = Field(default_factory=empty_severity_counts)

    @classmethod
    def from_scan(
        cls,
        scan: Scan,
        severity_counts: dict[str, int] | None = None,
    ) -> "ScanResponse":
        counts = empty_severity_counts()
        if severity_counts:
            for level, count in severity_counts.items():
                counts[level] = count
        return cls(
            scan_id=scan.id,
            sha256=scan.sha256,
            filename=scan.filename,
            size_bytes=scan.size_bytes,
            status=scan.status,
            application_name=scan.application_name,
            package_name=scan.package_name,
            version_name=scan.version_name if scan.version_name else "unknown",
            version_code=scan.version_code,
            risk_score=scan.risk_score,
            risk_grade=scan.risk_grade,
            risk_level=scan.risk_level,
            scan_completeness=scan.scan_completeness or "complete",
            created_at=scan.created_at,
            updated_at=scan.updated_at,
            error=scan.error,
            severity_counts=counts,
        )


class ScanListResponse(BaseModel):
    """One page of scans."""

    items: list[ScanResponse]
    total: int
    page: int
    page_size: int


class TriggeringFinding(BaseModel):
    """A finding that contributed to the indicative risk level."""

    id: int
    severity: str
    title: str


class ScanSummaryResponse(BaseModel):
    """Indicative risk level, deterministic score, grade and engine completeness."""

    scan_id: str
    label: str
    risk_level: str
    score: int | None = None
    grade: str | None = None
    severity_counts: dict[str, int]
    severity_distribution: dict[str, int] = Field(default_factory=empty_severity_counts)
    confidence_distribution: dict[str, int] = Field(default_factory=dict)
    engine_contributions: dict[str, int] = Field(default_factory=dict)
    scan_completeness: str = "complete"
    completed_engines: int = 0
    total_engines: int = 0
    triggering_findings: list[TriggeringFinding]
