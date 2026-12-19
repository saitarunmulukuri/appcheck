from datetime import datetime

from pydantic import BaseModel

from app.models.scan import Scan


class ScanResponse(BaseModel):
    """PayShield's public view of a scan; never includes MobSF credentials."""

    scan_id: str
    sha256: str
    filename: str
    size_bytes: int
    status: str
    application_name: str | None
    package_name: str | None
    version_name: str | None
    version_code: int | None
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_scan(cls, scan: Scan) -> "ScanResponse":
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
            created_at=scan.created_at,
            updated_at=scan.updated_at,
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
    """Indicative risk level, severity counts and the findings that triggered it."""

    scan_id: str
    label: str
    risk_level: str
    severity_counts: dict[str, int]
    triggering_findings: list[TriggeringFinding]
