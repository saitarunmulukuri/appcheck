from typing import Any

from app.scanners.base import (
    Confidence,
    NormalisedFinding,
    clean_text,
    map_mobsf_severity,
)


def normalise_manifest(section: dict[str, Any]) -> list[NormalisedFinding]:
    """One finding per entry in manifest_analysis.manifest_findings."""
    findings: list[NormalisedFinding] = []
    for item in section.get("manifest_findings") or []:
        if not isinstance(item, dict):
            continue
        severity = map_mobsf_severity(item.get("severity"))
        title = clean_text(item.get("title"))
        if severity is None or not title:
            continue
        rule = clean_text(item.get("rule"))
        component = clean_text(item.get("component")) or clean_text(item.get("name"))
        evidence_parts = [part for part in (rule, component) if part]
        findings.append(
            NormalisedFinding(
                title=title,
                description=clean_text(item.get("description")),
                severity=severity,
                confidence=Confidence.HIGH,
                category="manifest",
                verification_status="automated",
                evidence="; ".join(evidence_parts) or None,
                file_path="AndroidManifest.xml",
                source_rule_id=rule or None,
                affected_component=component or None,
                recommendation=(
                    "Review the manifest entry and remove unnecessary exposure or weakening "
                    "settings."
                ),
            )
        )
    return findings
