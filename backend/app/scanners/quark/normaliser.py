import json
from typing import Any

from app.scanners.base import Confidence, NormalisedFinding, Severity, clean_text

LABEL_TO_MASVS: dict[str, str] = {
    "network": "MASVS-NETWORK-1",
    "crypto": "MASVS-CRYPTO-1",
    "file": "MASVS-STORAGE-1",
    "reflection": "MASVS-RESILIENCE-1",
    "dex": "MASVS-RESILIENCE-1",
    "sms": "MASVS-PLATFORM-3",
    "calllog": "MASVS-PLATFORM-3",
    "camera": "MASVS-PLATFORM-3",
    "location": "MASVS-PLATFORM-3",
    "record": "MASVS-PLATFORM-3",
    "collection": "MASVS-PLATFORM-3",
}


def _map_confidence(raw: object) -> Confidence:
    text = clean_text(raw).rstrip("%")
    try:
        pct = int(text)
    except ValueError:
        return Confidence.LOW
    if pct >= 80:
        return Confidence.HIGH
    if pct >= 60:
        return Confidence.MEDIUM
    return Confidence.LOW


def _map_severity(score: object, confidence: Confidence) -> Severity:
    try:
        num_score = float(score) if isinstance(score, int | float | str) else 0.0
    except (TypeError, ValueError):
        num_score = 0.0

    # Neutral or negative score rules represent benign building-block API combinations.
    if num_score <= 0:
        return Severity.INFO
    # Level-3-only matches (<80% confidence) only prove both APIs exist somewhere in the APK,
    # not that they execute in the same method sequence. Keep them visible as Info (0 penalty).
    if confidence != Confidence.HIGH:
        return Severity.INFO
    if num_score >= 4.0:
        return Severity.HIGH
    if num_score >= 1.5:
        return Severity.MEDIUM
    return Severity.LOW


def _extract_caller(entry: dict[str, Any]) -> tuple[str | None, str | None]:
    for key in ("register", "sequence"):
        items = entry.get(key)
        if not isinstance(items, list):
            continue
        for item in items:
            if not isinstance(item, dict) or not item:
                continue
            signature = str(next(iter(item)))
            # Format: "Lcom/example/Foo; methodName (args)Ret"
            parts = signature.split(" ", 2)
            if len(parts) >= 2:
                return parts[0].strip(), parts[1].strip()
    return None, None


def normalise_quark_report(report_text: str) -> list[NormalisedFinding]:
    """Convert Quark Engine JSON report items into unified security indicators."""
    try:
        data: Any = json.loads(report_text)
    except json.JSONDecodeError:
        return []
    if not isinstance(data, dict):
        return []

    crimes = data.get("crimes")
    if not isinstance(crimes, list):
        return []

    findings: list[NormalisedFinding] = []
    for entry in crimes:
        if not isinstance(entry, dict):
            continue
        rule_id = clean_text(entry.get("rule"))
        crime_desc = clean_text(entry.get("crime"))
        if not crime_desc:
            continue

        confidence_str = clean_text(entry.get("confidence")) or "60%"
        confidence = _map_confidence(confidence_str)
        severity = _map_severity(entry.get("score"), confidence)
        labels = [
            clean_text(lbl).lower()
            for lbl in (entry.get("label") or [])
            if isinstance(lbl, str) and lbl.strip()
        ]
        masvs = next((LABEL_TO_MASVS[lbl] for lbl in labels if lbl in LABEL_TO_MASVS), None)
        affected_class, affected_method = _extract_caller(entry)
        file_path = affected_class.lstrip("L").rstrip(";") if affected_class else None
        perms = [str(p) for p in (entry.get("permissions") or []) if isinstance(p, str)]

        evidence_payload = {
            "rule": rule_id,
            "confidence": confidence_str,
            "score": entry.get("score"),
            "labels": labels,
            "permissions": perms,
            "native_api": entry.get("native_api") or [],
            "sequence": (entry.get("sequence") or [])[:3],
        }
        description = (
            f"Suspicious behaviour indicator matched by Quark rule {rule_id or 'unknown'} "
            f"(confidence {confidence_str}, rule score {entry.get('score')}). "
            "Rule matches indicate API combinations to review, not confirmed malware."
        )
        findings.append(
            NormalisedFinding(
                title=f"Behaviour indicator: {crime_desc}",
                description=description,
                severity=severity,
                confidence=confidence,
                category="behaviour",
                verification_status="needs_manual_review",
                masvs_category=masvs,
                evidence=json.dumps(evidence_payload),
                file_path=file_path[:512] if file_path else None,
                source="quark",
                source_rule_id=rule_id or None,
                affected_class=affected_class,
                affected_method=affected_method,
                permission_name=perms[0] if len(perms) == 1 else None,
                references=tuple(f"Quark label: {lbl}" for lbl in labels),
                recommendation=(
                    "Inspect the referenced caller methods and API call sequence to confirm "
                    "the behaviour aligns with intended app functionality."
                ),
            )
        )
    return findings
