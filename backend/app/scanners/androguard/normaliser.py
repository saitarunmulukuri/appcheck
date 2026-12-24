import json
from typing import Any

from app.scanners.base import Confidence, NormalisedFinding, Severity

VALID_SEVERITIES = {s.value: s for s in Severity}
VALID_CONFIDENCES = {c.value: c for c in Confidence}


def normalise_androguard_report(report_text: str) -> list[NormalisedFinding]:
    """Turn a serialised Androguard summary report back into NormalisedFindings when stored."""
    try:
        data: Any = json.loads(report_text)
    except json.JSONDecodeError:
        return []
    if not isinstance(data, dict):
        return []
    raw_findings = data.get("findings")
    if not isinstance(raw_findings, list):
        return []
    results: list[NormalisedFinding] = []
    for item in raw_findings:
        if not isinstance(item, dict):
            continue
        title = str(item.get("title") or "").strip()
        if not title:
            continue
        results.append(
            NormalisedFinding(
                title=title,
                description=str(item.get("description") or ""),
                severity=VALID_SEVERITIES.get(str(item.get("severity")), Severity.LOW),
                confidence=VALID_CONFIDENCES.get(str(item.get("confidence")), Confidence.MEDIUM),
                category=str(item.get("category") or "code"),
                verification_status=str(item.get("verification_status") or "automated"),
                masvs_category=item.get("masvs_category"),
                evidence=item.get("evidence"),
                file_path=item.get("file_path"),
                recommendation=item.get("recommendation"),
                source="androguard",
                source_rule_id=item.get("source_rule_id"),
                affected_component=item.get("affected_component"),
                affected_class=item.get("affected_class"),
                affected_method=item.get("affected_method"),
            )
        )
    return results
