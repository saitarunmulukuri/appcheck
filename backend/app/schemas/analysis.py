import json
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field

from app.models.finding_relationship import FindingRelationship
from app.models.scan_engine import ScanEngineExecution
from app.models.scan_permission import ScanPermission


def _load_json_list(raw: str | None) -> list[str]:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        return [str(x) for x in parsed] if isinstance(parsed, list) else []
    except json.JSONDecodeError:
        return []


def _load_json_dict(raw: str | None) -> dict[str, Any]:
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        return {}


class EngineAvailabilityResponse(BaseModel):
    """Availability status of configured static analysis engines."""

    engines: dict[str, str]


class ScanEngineResponse(BaseModel):
    """Execution status and diagnostic metadata for one engine on a scan."""

    engine_name: str
    engine_version: str | None = None
    status: str
    started_at: datetime | None = None
    completed_at: datetime | None = None
    duration_ms: int | None = None
    finding_count: int = 0
    error_message: str | None = None
    warnings: list[str] = Field(default_factory=list)
    metadata: dict[str, Any] = Field(default_factory=dict)

    @classmethod
    def from_model(cls, row: ScanEngineExecution) -> "ScanEngineResponse":
        return cls(
            engine_name=row.engine_name,
            engine_version=row.engine_version,
            status=row.status,
            started_at=row.started_at,
            completed_at=row.completed_at,
            duration_ms=row.duration_ms,
            finding_count=row.finding_count,
            error_message=row.error_message,
            warnings=_load_json_list(row.warnings_json),
            metadata=_load_json_dict(row.metadata_json),
        )


class ScanEngineListResponse(BaseModel):
    """Engine execution roster for a scan."""

    scan_id: str
    scan_status: str
    scan_completeness: str
    engines: list[ScanEngineResponse]


class PermissionObservationResponse(BaseModel):
    """Informational permission observation extracted from manifest and code."""

    id: int
    permission_name: str
    declared: bool
    granted: bool | None = None
    runtime_observed: bool = False
    sensitive: bool
    purpose: str
    api_usage_detected: bool
    code_evidence: str | None = None
    recommended_action: str
    source_engines: list[str] = Field(default_factory=list)

    @classmethod
    def from_model(cls, row: ScanPermission) -> "PermissionObservationResponse":
        return cls(
            id=row.id,
            permission_name=row.permission_name,
            declared=row.declared,
            granted=row.granted,
            runtime_observed=row.runtime_observed,
            sensitive=row.sensitive,
            purpose=row.purpose,
            api_usage_detected=row.api_usage_detected,
            code_evidence=row.code_evidence,
            recommended_action=row.recommended_action,
            source_engines=_load_json_list(row.source_engines_json),
        )


class ScanPermissionsResponse(BaseModel):
    """Declared permission inventory kept separate from vulnerability scoring."""

    scan_id: str
    note: str
    items: list[PermissionObservationResponse]


class GraphNodeResponse(BaseModel):
    """One finding node rendered in the finding relationship graph."""

    id: int
    title: str
    severity: str
    confidence: str
    category: str
    source: str
    contributing_engines: list[str] = Field(default_factory=list)
    masvs_category: str | None = None
    affected_component: str | None = None
    affected_class: str | None = None
    affected_method: str | None = None
    file_path: str | None = None
    evidence: str | None = None
    recommendation: str | None = None
    references: list[str] = Field(default_factory=list)


class GraphEdgeResponse(BaseModel):
    """One evidence-backed relationship edge connecting two finding nodes."""

    id: int
    source_finding_id: int
    target_finding_id: int
    relationship_type: str
    confidence: str
    is_inferred: bool
    evidence: str

    @classmethod
    def from_model(cls, row: FindingRelationship) -> "GraphEdgeResponse":
        return cls(
            id=row.id,
            source_finding_id=row.source_finding_id,
            target_finding_id=row.target_finding_id,
            relationship_type=row.relationship_type,
            confidence=row.confidence,
            is_inferred=row.is_inferred,
            evidence=row.evidence,
        )


class FindingGraphResponse(BaseModel):
    """Filtered High/Medium/Low finding nodes and evidence-backed relationships."""

    scan_id: str
    nodes: list[GraphNodeResponse]
    edges: list[GraphEdgeResponse]
    has_relationships: bool
    truncated: bool = False
