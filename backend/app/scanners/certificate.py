from typing import Any

from app.scanners.base import (
    Confidence,
    NormalisedFinding,
    clean_text,
    map_mobsf_severity,
)


def normalise_certificate(section: dict[str, Any]) -> list[NormalisedFinding]:
    """One finding per non-informational certificate_findings triple.

    MobSF shape: [severity, description, title].
    """
    findings: list[NormalisedFinding] = []
    for entry in section.get("certificate_findings") or []:
        if not isinstance(entry, list) or len(entry) < 3:
            continue
        severity = map_mobsf_severity(entry[0])
        if severity is None or entry[0] == "info":
            continue
        title = clean_text(entry[2]) or "Certificate finding"
        findings.append(
            NormalisedFinding(
                title=title,
                description=clean_text(entry[1]),
                severity=severity,
                confidence=Confidence.HIGH,
                category="certificate",
                verification_status="automated",
                evidence=f"certificate_findings: {title}",
                file_path="META-INF certificate",
                recommendation="Use a release certificate with a modern signing algorithm.",
            )
        )
    return findings
