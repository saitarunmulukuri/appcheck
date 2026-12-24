from typing import Any

from app.scanners.base import Confidence, NormalisedFinding, Severity, clean_text


def _tracker_name(item: object) -> str:
    if isinstance(item, dict):
        for key in ("name", "tracker", "title"):
            name = clean_text(item.get(key))
            if name:
                return name
    if isinstance(item, str) and item.strip():
        return item.strip()
    return "unknown tracker"


def normalise_trackers(section: dict[str, Any]) -> list[NormalisedFinding]:
    """Third-party trackers are privacy indicators, not vulnerabilities."""
    findings: list[NormalisedFinding] = []
    for item in section.get("trackers") or []:
        name = _tracker_name(item)
        findings.append(
            NormalisedFinding(
                title=f"Tracker detected: {name}",
                description="The APK includes a third-party analytics or advertising SDK.",
                severity=Severity.INFO,
                confidence=Confidence.MEDIUM,
                category="trackers",
                verification_status="needs_manual_review",
                evidence=name,
                recommendation="Confirm the tracker is expected and covered by the privacy policy.",
            )
        )
    return findings
