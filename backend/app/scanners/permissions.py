from typing import Any

from app.scanners.base import Confidence, NormalisedFinding, Severity, clean_text


def normalise_permissions(section: dict[str, Any]) -> list[NormalisedFinding]:
    """Permissions are information unless MobSF marks them dangerous."""
    findings: list[NormalisedFinding] = []
    for name, info in section.items():
        if not isinstance(info, dict) or info.get("status") != "dangerous":
            continue
        description = clean_text(info.get("description")) or clean_text(info.get("info"))
        findings.append(
            NormalisedFinding(
                title=f"Dangerous permission: {name}",
                description=description,
                severity=Severity.LOW,
                confidence=Confidence.HIGH,
                category="permission",
                verification_status="automated",
                evidence=name,
                file_path="AndroidManifest.xml",
                recommendation="Remove the permission if the feature does not require it.",
            )
        )
    return findings
