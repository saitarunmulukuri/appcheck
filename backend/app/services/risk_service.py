from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass

from app.models.finding import Finding

# Documented PayShield risk rule (applied to normalised findings):
#   High   if there is any Critical finding or 3 or more High findings
#   Medium if there is any High finding or 5 or more Medium findings
#   Low    otherwise
# The level is indicative only; it summarises automated indicators.
RISK_HIGH_MIN_HIGH = 3
RISK_MEDIUM_MIN_MEDIUM = 5


@dataclass(frozen=True)
class RiskAssessment:
    """The computed risk level plus the findings that triggered it."""

    risk_level: str
    triggering_findings: list[Finding]


def assess_risk(findings: Sequence[Finding]) -> RiskAssessment:
    """Apply the documented rule and keep the triggering findings."""
    counts = Counter(finding.severity for finding in findings)

    if counts["Critical"] >= 1 or counts["High"] >= RISK_HIGH_MIN_HIGH:
        risk_level = "High"
        trigger_severities = {"Critical", "High"}
    elif counts["High"] >= 1 or counts["Medium"] >= RISK_MEDIUM_MIN_MEDIUM:
        risk_level = "Medium"
        trigger_severities = {"High", "Medium"}
    else:
        risk_level = "Low"
        trigger_severities = set()

    triggering = [finding for finding in findings if finding.severity in trigger_severities]
    return RiskAssessment(risk_level=risk_level, triggering_findings=triggering)
