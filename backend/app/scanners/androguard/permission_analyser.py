from androguard.core.apk import APK

from app.scanners.base import PermissionObservation
from app.scanners.permissions_catalog import build_permission_observation


def analyse_permissions(
    apk: APK,
    permission_api_refs: dict[str, list[str]],
) -> list[PermissionObservation]:
    """Extract declared Android permissions as informational privacy metadata only."""
    declared = sorted(set(apk.get_permissions() or []))
    details = apk.get_details_permissions() or {}
    observations: list[PermissionObservation] = []

    for perm in declared:
        detail = details.get(perm)
        protection_level = detail[0] if isinstance(detail, list) and detail else None
        description = detail[2] if isinstance(detail, list) and len(detail) > 2 else None
        refs = permission_api_refs.get(perm, [])
        observations.append(
            build_permission_observation(
                perm,
                declared=True,
                mobsf_status="dangerous"
                if isinstance(protection_level, str) and "dangerous" in protection_level.lower()
                else None,
                mobsf_description=description,
                api_usage_detected=bool(refs),
                code_evidence=", ".join(refs[:5]) if refs else None,
                source_engines=("androguard",),
            )
        )
    return observations
