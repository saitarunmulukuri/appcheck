from dataclasses import dataclass
from enum import Enum

# MobSF severity -> PayShield severity (documented mapping, applied consistently):
#   high    -> High
#   warning -> Medium
#   info    -> Low (skipped for certificate "info" entries, which are positive facts)
#   hotspot -> Medium, flagged for manual review
MOBSF_SEVERITY_MAP = {"high": "High", "warning": "Medium", "info": "Low", "hotspot": "Medium"}


class Severity(str, Enum):
    """PayShield's five severity levels."""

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
class NormalisedFinding:
    """A finding derived only from fields MobSF actually reported."""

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


def map_mobsf_severity(value: object) -> Severity | None:
    """Translate a MobSF severity string; None when it is not a finding."""
    if not isinstance(value, str):
        return None
    mapped = MOBSF_SEVERITY_MAP.get(value.lower())
    return Severity(mapped) if mapped else None


def clean_text(value: object) -> str:
    """Return a stripped string or an empty string."""
    return value.strip() if isinstance(value, str) else ""
