from pydantic import BaseModel

from app.models.finding import Finding


class FindingResponse(BaseModel):
    """One normalised finding."""

    id: int
    scan_id: str
    title: str
    description: str
    severity: str
    confidence: str
    category: str
    masvs_category: str | None
    evidence: str | None
    file_path: str | None
    recommendation: str | None
    verification_status: str
    source: str

    @classmethod
    def from_finding(cls, finding: Finding) -> "FindingResponse":
        return cls(
            id=finding.id,
            scan_id=finding.scan_id,
            title=finding.title,
            description=finding.description,
            severity=finding.severity,
            confidence=finding.confidence,
            category=finding.category,
            masvs_category=finding.masvs_category,
            evidence=finding.evidence,
            file_path=finding.file_path,
            recommendation=finding.recommendation,
            verification_status=finding.verification_status,
            source=finding.source,
        )


class FindingListResponse(BaseModel):
    """One page of findings."""

    items: list[FindingResponse]
    total: int
    page: int
    page_size: int
    severity_counts: dict[str, int]
