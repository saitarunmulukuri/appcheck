import json
from typing import Any

from app.scanners.base import Confidence, NormalisedFinding, Severity, clean_text

# CVSS -> AppCheck severity:
#   >= 7.0 High, 4.0-6.9 Medium, 0.1-3.9 Low, missing or 0 -> Medium (rule still fired)
SEVERITY_BY_CVSS = ((7.0, Severity.HIGH), (4.0, Severity.MEDIUM), (0.1, Severity.LOW))


def severity_from_cvss(cvss: object) -> Severity:
    """Map MobSF's CVSS score to an AppCheck severity."""
    if not isinstance(cvss, int | float) or isinstance(cvss, bool):
        return Severity.MEDIUM
    for threshold, severity in SEVERITY_BY_CVSS:
        if cvss >= threshold:
            return severity
    return Severity.MEDIUM


def normalise_code(section: dict[str, Any]) -> list[NormalisedFinding]:
    """One finding per rule in code_analysis.findings."""
    findings: list[NormalisedFinding] = []
    rules = section.get("findings")
    if not isinstance(rules, dict):
        return findings
    for rule, entry in rules.items():
        if not isinstance(entry, dict):
            continue
        metadata = entry.get("metadata") or {}
        files = entry.get("files") or {}
        if not isinstance(files, dict) or not files:
            continue
        file_path = next(iter(files))
        severity = severity_from_cvss(metadata.get("cvss"))
        description_parts = [
            clean_text(metadata.get("cwe")),
            clean_text(metadata.get("owasp-mobile")),
        ]
        masvs = clean_text(metadata.get("masvs")) or None
        findings.append(
            NormalisedFinding(
                title=rule.replace("_", " "),
                description="; ".join(part for part in description_parts if part),
                severity=severity,
                confidence=Confidence.HIGH,
                category="code",
                verification_status="automated",
                masvs_category=masvs[:32] if masvs else None,
                evidence=json.dumps(files),
                file_path=file_path[:512],
                source_rule_id=rule,
                references=tuple(part for part in description_parts if part),
                recommendation=(
                    "Review the flagged source code and apply secure coding practices for this "
                    "rule."
                ),
            )
        )
    return findings
