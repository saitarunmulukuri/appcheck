from typing import Any

from app.scanners.base import (
    Confidence,
    NormalisedFinding,
    PermissionObservation,
    Severity,
    clean_text,
)
from app.scanners.permissions_catalog import build_permission_observation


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
                permission_name=name,
                recommendation="Remove the permission if the feature does not require it.",
            )
        )
    return findings


def extract_mobsf_permissions(section: dict[str, Any]) -> list[PermissionObservation]:
    """Extract all declared permissions from MobSF output as informational records."""
    observations: list[PermissionObservation] = []
    for name, info in section.items():
        if not isinstance(name, str) or not name.strip():
            continue
        if isinstance(info, dict):
            status = clean_text(info.get("status")) or None
            desc = clean_text(info.get("description")) or clean_text(info.get("info")) or None
        else:
            status = None
            desc = None
        observations.append(
            build_permission_observation(
                name.strip(),
                declared=True,
                mobsf_status=status,
                mobsf_description=desc,
                source_engines=("mobsf",),
            )
        )
    return observations
