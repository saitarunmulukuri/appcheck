from collections.abc import Sequence
from dataclasses import dataclass

from app.models.finding import Finding
from app.rules.security_rules import SECURITY_RULES, SecurityRule


@dataclass(frozen=True)
class RuleResult:
    """The outcome of one security rule against a scan's findings."""

    rule: SecurityRule
    status: str  # triggered / not_observed / manual_review
    finding_ids: list[int]


def assess_security_rules(findings: Sequence[Finding]) -> list[RuleResult]:
    """Evaluate every security rule against normalised findings."""
    results: list[RuleResult] = []
    for rule in SECURITY_RULES:
        if rule.support == "manual_review":
            results.append(RuleResult(rule=rule, status="manual_review", finding_ids=[]))
            continue
        matched = [finding.id for finding in findings if rule.matches(finding)]
        status = "triggered" if matched else "not_observed"
        results.append(RuleResult(rule=rule, status=status, finding_ids=matched))
    return results


def masvs_coverage(findings: Sequence[Finding]) -> dict[str, int]:
    """Count findings per MASVS category (only categories the scanner reported)."""
    coverage: dict[str, int] = {}
    for finding in findings:
        if finding.masvs_category:
            coverage[finding.masvs_category] = coverage.get(finding.masvs_category, 0) + 1
    return dict(sorted(coverage.items()))
