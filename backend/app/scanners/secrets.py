from typing import Any

from app.scanners.base import Confidence, NormalisedFinding, Severity


def normalise_secrets(section: list[Any]) -> list[NormalisedFinding]:
    """MobSF string matches are indicators only, so confidence stays Low."""
    findings: list[NormalisedFinding] = []
    for secret in section:
        if not isinstance(secret, str) or not secret.strip():
            continue
        findings.append(
            NormalisedFinding(
                title="Potential hardcoded secret",
                description=(
                    "MobSF matched a string that may be a hardcoded credential or key. "
                    "This is a heuristic and needs manual verification."
                ),
                severity=Severity.LOW,
                confidence=Confidence.LOW,
                category="secrets",
                verification_status="needs_manual_review",
                evidence=secret[:300],
                recommendation="Move secrets to secure storage and rotate any real key.",
            )
        )
    return findings
