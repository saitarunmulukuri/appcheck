from collections.abc import Sequence
from dataclasses import dataclass

from app.models.finding import Finding
from app.rules.payment_rules import RULES, PaymentRule


@dataclass(frozen=True)
class RuleResult:
    """The outcome of one payment rule against a scan's findings."""

    rule: PaymentRule
    status: str  # triggered / not_observed / manual_review
    finding_ids: list[int]


def assess_payment_rules(findings: Sequence[Finding]) -> list[RuleResult]:
    """Evaluate every payment rule against normalised findings."""
    results: list[RuleResult] = []
    for rule in RULES:
        if rule.support == "manual_review":
            results.append(RuleResult(rule=rule, status="manual_review", finding_ids=[]))
            continue
        matched = [finding.id for finding in findings if rule.matches(finding)]
        status = "triggered" if matched else "not_observed"
        results.append(RuleResult(rule=rule, status=status, finding_ids=matched))
    return results


def masvs_coverage(findings: Sequence[Finding]) -> dict[str, int]:
    """Count findings per MASVS category (only categories MobSF reported)."""
    coverage: dict[str, int] = {}
    for finding in findings:
        if finding.masvs_category:
            coverage[finding.masvs_category] = coverage.get(finding.masvs_category, 0) + 1
    return dict(sorted(coverage.items()))
