import json
from typing import Any

from app.scanners.base import NormalisedFinding
from app.scanners.mobsf.certificate import normalise_certificate
from app.scanners.mobsf.code import normalise_code
from app.scanners.mobsf.manifest import normalise_manifest
from app.scanners.mobsf.permissions import normalise_permissions
from app.scanners.mobsf.secrets import normalise_secrets
from app.scanners.mobsf.trackers import normalise_trackers

# Sections with a verified real-report shape. network_security is intentionally
# absent: both real reports had empty network_findings, so its item shape could
# not be verified and no finding is invented for it.


def normalise_mobsf_report(report_text: str) -> list[NormalisedFinding]:
    """Turn raw MobSF JSON into normalised findings."""
    try:
        data = json.loads(report_text)
    except json.JSONDecodeError:
        return []
    if not isinstance(data, dict):
        return []

    results: list[NormalisedFinding] = []
    for key, normaliser in (
        ("manifest_analysis", normalise_manifest),
        ("code_analysis", normalise_code),
        ("permissions", normalise_permissions),
        ("certificate_analysis", normalise_certificate),
        ("trackers", normalise_trackers),
    ):
        section: Any = data.get(key)
        if isinstance(section, dict):
            results.extend(normaliser(section))

    secrets: Any = data.get("secrets")
    if isinstance(secrets, list):
        results.extend(normalise_secrets(secrets))

    return results
