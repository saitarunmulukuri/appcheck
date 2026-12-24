import hashlib
from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum
from pathlib import Path
from typing import Any, Protocol, runtime_checkable

# MobSF severity -> AppCheck severity (documented mapping, applied consistently):
#   high    -> High
#   warning -> Medium
#   info    -> Low (skipped for certificate "info" entries, which are positive facts)
#   hotspot -> Medium, flagged for manual review
MOBSF_SEVERITY_MAP = {"high": "High", "warning": "Medium", "info": "Low", "hotspot": "Medium"}


class EngineStatus(str, Enum):
    """Execution states tracked independently per analysis engine."""

    PENDING = "PENDING"
    RUNNING = "RUNNING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"
    UNAVAILABLE = "UNAVAILABLE"
    SKIPPED = "SKIPPED"


class Severity(str, Enum):
    """AppCheck's five severity levels."""

    CRITICAL = "Critical"
    HIGH = "High"
    MEDIUM = "Medium"
    LOW = "Low"
    INFO = "Info"


class Confidence(str, Enum):
    """How strongly the evidence supports a finding."""

    HIGH = "High"
    MEDIUM = "Medium"
    LOW = "Low"


@dataclass(frozen=True)
class PermissionObservation:
    """Informational permission metadata extracted by static engines."""

    name: str
    declared: bool = True
    granted: bool | None = None
    runtime_observed: bool = False
    sensitive: bool = False
    purpose: str = ""
    api_usage_detected: bool = False
    code_evidence: str | None = None
    recommended_action: str = ""
    source_engines: tuple[str, ...] = ()


@dataclass(frozen=True)
class NormalisedFinding:
    """A unified finding derived only from fields analysis engines actually reported."""

    title: str
    description: str
    severity: Severity
    confidence: Confidence
    category: str
    verification_status: str
    masvs_category: str | None = None
    evidence: str | None = None
    file_path: str | None = None
    recommendation: str | None = None
    source: str = "mobsf"
    source_rule_id: str | None = None
    affected_component: str | None = None
    affected_class: str | None = None
    affected_method: str | None = None
    permission_name: str | None = None
    references: tuple[str, ...] = ()
    fingerprint: str | None = None
    contributing_engines: tuple[str, ...] = ()
    raw_evidence: str | None = None

    def resolved_fingerprint(self) -> str:
        """Compute a deterministic deduplication key without hiding distinct targets."""
        if self.fingerprint:
            return self.fingerprint
        parts = [
            (self.category or "").strip().lower(),
            (self.source_rule_id or self.title).strip().lower(),
            (self.affected_component or "").strip().lower(),
            (self.affected_class or "").strip().lower(),
            (self.affected_method or "").strip().lower(),
            (self.permission_name or "").strip().lower(),
            (self.file_path or "").strip().lower(),
        ]
        raw = "|".join(parts)
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()


@dataclass(frozen=True)
class ScannerResult:
    """Output returned by a static analysis engine adapter."""

    engine: str
    raw_report: str = ""
    findings: list[NormalisedFinding] = field(default_factory=list)
    engine_version: str | None = None
    status: EngineStatus = EngineStatus.COMPLETED
    started_at: datetime | None = None
    completed_at: datetime | None = None
    duration_ms: int | None = None
    permissions: list[PermissionObservation] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    metadata: dict[str, Any] = field(default_factory=dict)


@runtime_checkable
class ScannerAdapter(Protocol):
    """Common contract for static APK analysis engines (MobSF, Androguard, Quark)."""

    engine_name: str

    def is_available(self) -> bool:
        """Return True when the underlying analysis engine is ready to accept scans."""
        ...

    def scan_apk(self, apk_path: Path) -> ScannerResult:
        """Run static analysis on an APK file and return raw + normalised output."""
        ...


def map_mobsf_severity(value: object) -> Severity | None:
    """Translate a MobSF severity string; None when it is not a finding."""
    if not isinstance(value, str):
        return None
    mapped = MOBSF_SEVERITY_MAP.get(value.lower())
    return Severity(mapped) if mapped else None


def clean_text(value: object) -> str:
    """Return a stripped string or an empty string."""
    return value.strip() if isinstance(value, str) else ""
