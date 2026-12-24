import json
from datetime import datetime

from pydantic import BaseModel, Field

from app.models.finding import Finding


def _decode_json_list(raw: str | None, fallback: str | None = None) -> list[str]:
    if raw:
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, list):
                return [str(item) for item in parsed]
        except json.JSONDecodeError:
            pass
    return [fallback] if fallback else []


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
    source_rule_id: str | None = None
    affected_component: str | None = None
    affected_class: str | None = None
    affected_method: str | None = None
    permission_name: str | None = None
    references: list[str] = Field(default_factory=list)
    fingerprint: str | None = None
    contributing_engines: list[str] = Field(default_factory=list)
    first_detected_at: datetime | None = None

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
            source_rule_id=finding.source_rule_id,
            affected_component=finding.affected_component,
            affected_class=finding.affected_class,
            affected_method=finding.affected_method,
            permission_name=finding.permission_name,
            references=_decode_json_list(finding.references_json),
            fingerprint=finding.fingerprint,
            contributing_engines=_decode_json_list(
                finding.contributing_engines_json, fallback=finding.source
            ),
            first_detected_at=finding.first_detected_at,
        )


class FindingListResponse(BaseModel):
    """One page of findings."""

    items: list[FindingResponse]
    total: int
    page: int
    page_size: int
    severity_counts: dict[str, int]
