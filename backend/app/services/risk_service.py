import math
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass, field

from app.models.finding import Finding
from app.models.scan_engine import ScanEngineExecution
from app.scanners.base import EngineStatus

# Legacy rule-based indicative risk thresholds (kept for backwards compatibility):
#   High   if any non-Low-confidence Critical finding or 3+ non-Low-confidence High findings
#   Medium if any Critical/High finding or 5+ Medium findings
#   Low    otherwise
RISK_HIGH_MIN_HIGH = 3
RISK_MEDIUM_MIN_MEDIUM = 5

# Smooth asymptotic 0-100 risk score (0 = safest / no findings, 100 = highest risk):
#   risk_score = round(100 * (1 - exp(-penalty / SCORE_DECAY_SCALE)))
# Keeps small finding counts responsive while differentiating moderate vs severe real apps.
SCORE_DECAY_SCALE = 160.0

# Deterministic scoring weights and confidence adjustments:
SEVERITY_WEIGHTS: dict[str, int] = {
    "Critical": 10,
    "High": 7,
    "Medium": 4,
    "Low": 2,
    "Info": 0,
}

CONFIDENCE_FACTORS: dict[str, float] = {
    "High": 1.0,
    "Medium": 0.75,
    "Low": 0.4,
}


def grade_for_score(score: int | None) -> str | None:
    """Convert numeric risk score (0=safest, 100=highest risk) into letter grade A-F."""
    if score is None:
        return None
    if score <= 10:
        return "A"
    if score <= 25:
        return "B"
    if score <= 40:
        return "C"
    if score <= 60:
        return "D"
    return "F"


@dataclass(frozen=True)
class RiskAssessment:
    """Deterministic risk assessment, score, grade, and engine completeness."""

    risk_level: str
    triggering_findings: list[Finding]
    score: int | None = None
    grade: str | None = None
    severity_distribution: dict[str, int] = field(default_factory=dict)
    confidence_distribution: dict[str, int] = field(default_factory=dict)
    engine_contributions: dict[str, int] = field(default_factory=dict)
    scan_completeness: str = "complete"
    completed_engines: int = 0
    total_engines: int = 0


def assess_risk(
    findings: Sequence[Finding],
    engines: Sequence[ScanEngineExecution] = (),
) -> RiskAssessment:
    """Apply transparent deterministic risk scoring over deduplicated security findings.

    Informational permission declarations (category == 'permission') and Info findings
    have zero impact on security score and risk level. Duplicate findings carrying the
    same non-empty fingerprint are only counted once.
    """
    non_permission = [f for f in findings if (f.category or "").lower() != "permission"]

    # Deduplicate in case un-merged rows exist with identical fingerprints.
    seen_fps: set[str] = set()
    scored_findings: list[Finding] = []
    for f in non_permission:
        fp = getattr(f, "fingerprint", None)
        if fp:
            if fp in seen_fps:
                continue
            seen_fps.add(fp)
        scored_findings.append(f)

    counts = Counter(finding.severity for finding in scored_findings)
    conf_counts = Counter(finding.confidence for finding in scored_findings)
    actionable_high = sum(
        1 for f in scored_findings if f.severity == "High" and f.confidence != "Low"
    )
    actionable_critical = sum(
        1 for f in scored_findings if f.severity == "Critical" and f.confidence != "Low"
    )

    if actionable_critical >= 1 or actionable_high >= RISK_HIGH_MIN_HIGH:
        risk_level = "High"
        trigger_severities = {"Critical", "High"}
    elif (
        counts["High"] >= 1 or counts["Critical"] >= 1 or counts["Medium"] >= RISK_MEDIUM_MIN_MEDIUM
    ):
        risk_level = "Medium"
        trigger_severities = {"Critical", "High", "Medium"}
    else:
        risk_level = "Low"
        trigger_severities = set()

    triggering = [finding for finding in scored_findings if finding.severity in trigger_severities]

    total_engines = len(engines)
    completed_engines = sum(
        1 for engine in engines if engine.status == EngineStatus.COMPLETED.value
    )
    if total_engines == 0:
        scan_completeness = "complete"
    elif completed_engines == total_engines:
        scan_completeness = "complete"
    elif completed_engines > 0:
        scan_completeness = "partial"
    else:
        scan_completeness = "incomplete"

    if total_engines > 0 and completed_engines == 0:
        score = None
    else:
        penalty = sum(
            SEVERITY_WEIGHTS.get(finding.severity, 0)
            * CONFIDENCE_FACTORS.get(finding.confidence, 0.5)
            for finding in scored_findings
        )
        score = max(0, min(100, round(100.0 * (1.0 - math.exp(-penalty / SCORE_DECAY_SCALE)))))

    engine_contrib: Counter[str] = Counter()
    for f in non_permission:
        engine_contrib[f.source] += 1

    severity_dist = {
        level: counts.get(level, 0) for level in ("Critical", "High", "Medium", "Low", "Info")
    }
    confidence_dist = {level: conf_counts.get(level, 0) for level in ("High", "Medium", "Low")}

    return RiskAssessment(
        risk_level=risk_level,
        triggering_findings=triggering,
        score=score,
        grade=grade_for_score(score),
        severity_distribution=severity_dist,
        confidence_distribution=confidence_dist,
        engine_contributions=dict(sorted(engine_contrib.items())),
        scan_completeness=scan_completeness,
        completed_engines=completed_engines,
        total_engines=total_engines,
    )
