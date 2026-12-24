import hashlib
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass

from app.models.finding import Finding
from app.scanners.base import Confidence, NormalisedFinding, PermissionObservation, Severity

SEVERITY_RANK: dict[Severity, int] = {
    Severity.CRITICAL: 4,
    Severity.HIGH: 3,
    Severity.MEDIUM: 2,
    Severity.LOW: 1,
    Severity.INFO: 0,
}

CONFIDENCE_RANK: dict[Confidence, int] = {
    Confidence.HIGH: 3,
    Confidence.MEDIUM: 2,
    Confidence.LOW: 1,
}

CANONICAL_RULE_ALIASES: tuple[tuple[tuple[str, ...], str], ...] = (
    (("debuggable",), "manifest.debuggable"),
    (("allowbackup", "backup enabled", "backed up"), "manifest.allow_backup"),
    (("cleartext", "clear text"), "manifest.cleartext_traffic"),
    (("webview", "allow_file", "allowfileaccess"), "code.webview_file_access"),
    (("webview", "javascript", "setjavascriptenabled"), "code.webview_js"),
    (("sslerror", "ssl_proceed", "trustmanager", "trust_all"), "code.tls_validation"),
    (("aes", "ecb", "des", "cipher"), "code.weak_cipher"),
    (("md5", "sha-1", "sha1"), "code.weak_hash"),
)


@dataclass(frozen=True)
class CorrelatedRelationship:
    """In-memory relationship record ready for database persistence."""

    source_finding_id: int
    target_finding_id: int
    relationship_type: str
    confidence: str
    is_inferred: bool
    evidence: str


def _normalise_target(finding: NormalisedFinding) -> str:
    if finding.affected_component:
        return finding.affected_component.strip().lower()
    if finding.permission_name:
        return finding.permission_name.strip().lower()
    if finding.affected_class and finding.affected_method:
        cls = finding.affected_class.strip().lstrip("L").rstrip(";").replace("/", ".").lower()
        return f"{cls}->{finding.affected_method.strip().lower()}"
    if finding.file_path:
        return (
            finding.file_path.strip()
            .lstrip("L")
            .rstrip(";")
            .replace("/", ".")
            .removesuffix(".java")
            .removesuffix(".kt")
            .lower()
        )
    return ""


def _canonical_issue_family(finding: NormalisedFinding) -> str | None:
    text = f"{finding.source_rule_id or ''} {finding.title}".lower()
    if "not protected" in text or "exported" in text:
        if finding.affected_component:
            return "manifest.exported_component"
    for keywords, canonical in CANONICAL_RULE_ALIASES:
        if (
            all(kw in text for kw in keywords)
            or (
                keywords == ("allowbackup", "backup enabled", "backed up")
                and any(kw in text for kw in keywords)
            )
            or (keywords == ("cleartext", "clear text") and any(kw in text for kw in keywords))
        ):
            return canonical
    return None


def compute_dedup_key(finding: NormalisedFinding) -> str:
    """Compute a conservative deduplication fingerprint across engines.

    Two findings merge ONLY when they match on both underlying issue identity
    AND target component/class/permission/path, never merely similar titles.
    """
    family = _canonical_issue_family(finding)
    target = _normalise_target(finding)
    if family:
        key_parts = [finding.category.strip().lower(), family, target]
    else:
        rule_part = (finding.source_rule_id or finding.title).strip().lower()
        key_parts = [finding.category.strip().lower(), rule_part, target]
    return hashlib.sha256("|".join(key_parts).encode("utf-8")).hexdigest()


def _merge_evidence(items: Sequence[NormalisedFinding]) -> str | None:
    parts: list[str] = []
    seen: set[str] = set()
    for item in items:
        ev = (item.evidence or "").strip()
        if not ev:
            continue
        tagged = f"[{item.source}] {ev}" if len(items) > 1 else ev
        if tagged not in seen:
            seen.add(tagged)
            parts.append(tagged)
    return "\n".join(parts) if parts else None


def deduplicate_findings(findings: Sequence[NormalisedFinding]) -> list[NormalisedFinding]:
    """Consolidate identical cross-engine findings while preserving all evidence."""
    grouped: dict[str, list[NormalisedFinding]] = defaultdict(list)
    order: list[str] = []
    for item in findings:
        base_key = compute_dedup_key(item)
        key = base_key
        # Never collapse distinct findings emitted by the same engine (e.g., two different secrets)
        # unless their evidence is also identical.
        if key in grouped and any(
            existing.source == item.source and existing.evidence != item.evidence
            for existing in grouped[key]
        ):
            ev_hash = hashlib.sha256((item.evidence or item.title).encode("utf-8")).hexdigest()[:12]
            key = f"{base_key}:{ev_hash}"
        if key not in grouped:
            order.append(key)
        grouped[key].append(item)

    merged: list[NormalisedFinding] = []
    for key in order:
        fp_value = key.split(":", 1)[0]
        items = grouped[key]
        if len(items) == 1:
            single = items[0]
            engines = single.contributing_engines or (single.source,)
            merged.append(
                NormalisedFinding(
                    title=single.title,
                    description=single.description,
                    severity=single.severity,
                    confidence=single.confidence,
                    category=single.category,
                    verification_status=single.verification_status,
                    masvs_category=single.masvs_category,
                    evidence=single.evidence,
                    file_path=single.file_path,
                    recommendation=single.recommendation,
                    source=single.source,
                    source_rule_id=single.source_rule_id,
                    affected_component=single.affected_component,
                    affected_class=single.affected_class,
                    affected_method=single.affected_method,
                    permission_name=single.permission_name,
                    references=single.references,
                    fingerprint=fp_value,
                    contributing_engines=engines,
                    raw_evidence=single.evidence,
                )
            )
            continue

        # Multiple engines detected the same underlying issue.
        # Take max severity observed (never inflate beyond reported severity) and max confidence.
        best_severity = max(items, key=lambda x: SEVERITY_RANK[x.severity]).severity
        best_confidence = max(items, key=lambda x: CONFIDENCE_RANK[x.confidence]).confidence
        primary = max(
            items,
            key=lambda x: (
                SEVERITY_RANK[x.severity],
                CONFIDENCE_RANK[x.confidence],
                len(x.description or ""),
            ),
        )
        engines_tuple = tuple(
            dict.fromkeys(
                e for item in items for e in (item.contributing_engines or (item.source,))
            )
        )
        refs_tuple = tuple(dict.fromkeys(r for item in items for r in item.references))
        masvs = next((item.masvs_category for item in items if item.masvs_category), None)
        desc = max((item.description for item in items if item.description), key=len, default="")
        rec = max((item.recommendation or "" for item in items), key=len, default="") or None
        ver_status = (
            "automated"
            if any(item.verification_status == "automated" for item in items)
            else primary.verification_status
        )
        merged.append(
            NormalisedFinding(
                title=primary.title,
                description=desc,
                severity=best_severity,
                confidence=best_confidence,
                category=primary.category,
                verification_status=ver_status,
                masvs_category=masvs,
                evidence=_merge_evidence(items),
                file_path=next((i.file_path for i in items if i.file_path), None),
                recommendation=rec,
                source=primary.source,
                source_rule_id=next((i.source_rule_id for i in items if i.source_rule_id), None),
                affected_component=next(
                    (i.affected_component for i in items if i.affected_component), None
                ),
                affected_class=next((i.affected_class for i in items if i.affected_class), None),
                affected_method=next((i.affected_method for i in items if i.affected_method), None),
                permission_name=next((i.permission_name for i in items if i.permission_name), None),
                references=refs_tuple,
                fingerprint=fp_value,
                contributing_engines=engines_tuple,
                raw_evidence=_merge_evidence(items),
            )
        )
    return merged


def merge_permissions(
    observations: Sequence[PermissionObservation],
) -> list[PermissionObservation]:
    """Merge permission records emitted across engines into unique permission entries."""
    grouped: dict[str, list[PermissionObservation]] = defaultdict(list)
    for obs in observations:
        grouped[obs.name].append(obs)

    merged: list[PermissionObservation] = []
    for name in sorted(grouped):
        group = grouped[name]
        engines = tuple(dict.fromkeys(e for item in group for e in item.source_engines))
        evidences = [item.code_evidence for item in group if item.code_evidence]
        merged.append(
            PermissionObservation(
                name=name,
                declared=any(item.declared for item in group),
                granted=None,
                runtime_observed=False,
                sensitive=any(item.sensitive for item in group),
                purpose=max((item.purpose for item in group if item.purpose), key=len, default=""),
                api_usage_detected=any(item.api_usage_detected for item in group),
                code_evidence="; ".join(dict.fromkeys(evidences)) if evidences else None,
                recommended_action=max(
                    (item.recommended_action for item in group if item.recommended_action),
                    key=len,
                    default="",
                ),
                source_engines=engines,
            )
        )
    return merged


def _normalized_code_location(finding: Finding) -> str | None:
    if finding.affected_class:
        return finding.affected_class.strip().lstrip("L").rstrip(";").replace("/", ".").lower()
    if (
        finding.file_path
        and finding.file_path != "AndroidManifest.xml"
        and finding.file_path != "META-INF certificate"
    ):
        return (
            finding.file_path.strip()
            .replace("/", ".")
            .removesuffix(".java")
            .removesuffix(".kt")
            .lower()
        )
    return None


def correlate_findings(
    findings: Sequence[Finding],
    *,
    max_edges: int = 200,
) -> list[CorrelatedRelationship]:
    """Build strictly evidence-backed relationships among persisted findings.

    Never connects nodes arbitrarily; inferred domain links are marked is_inferred=True.
    """
    relevant = [
        f
        for f in findings
        if (f.category or "").lower() != "permission"
        and f.severity in {"Critical", "High", "Medium", "Low"}
    ]
    if len(relevant) < 2:
        return []

    edges: list[CorrelatedRelationship] = []
    seen_pairs: set[tuple[int, int]] = set()

    def add_edge(
        a: Finding,
        b: Finding,
        rel_type: str,
        confidence: str,
        is_inferred: bool,
        evidence: str,
    ) -> bool:
        if len(edges) >= max_edges or a.id == b.id:
            return False
        pair = (min(a.id, b.id), max(a.id, b.id))
        if pair in seen_pairs:
            return False
        seen_pairs.add(pair)
        edges.append(
            CorrelatedRelationship(
                source_finding_id=pair[0],
                target_finding_id=pair[1],
                relationship_type=rel_type,
                confidence=confidence,
                is_inferred=is_inferred,
                evidence=evidence,
            )
        )
        return True

    # 1. Concrete shared class / code location
    by_class: dict[str, list[Finding]] = defaultdict(list)
    for item in relevant:
        loc = _normalized_code_location(item)
        if loc:
            by_class[loc].append(item)
    for loc, items in by_class.items():
        if len(items) < 2:
            continue
        for i in range(len(items)):
            for j in range(i + 1, min(i + 6, len(items))):
                same_method = (
                    items[i].affected_method
                    and items[i].affected_method == items[j].affected_method
                )
                add_edge(
                    items[i],
                    items[j],
                    "shared_code_location",
                    "High" if same_method else "Medium",
                    is_inferred=not same_method,
                    evidence=(
                        f"Both reference class/file '{loc}'"
                        + (f" method '{items[i].affected_method}'" if same_method else "")
                    ),
                )

    # 2. Concrete shared manifest component (excluding root "application")
    by_component: dict[str, list[Finding]] = defaultdict(list)
    for item in relevant:
        comp = (item.affected_component or "").strip()
        if comp and comp.lower() != "application":
            by_component[comp.lower()].append(item)
    for comp, items in by_component.items():
        if len(items) < 2:
            continue
        for i in range(len(items)):
            for j in range(i + 1, min(i + 6, len(items))):
                add_edge(
                    items[i],
                    items[j],
                    "shared_component",
                    "High",
                    is_inferred=False,
                    evidence=f"Both affect manifest component '{comp}'",
                )

    # 3. Potential correlation on shared OWASP MASVS security domain (chain bounded per domain)
    by_masvs: dict[str, list[Finding]] = defaultdict(list)
    for item in relevant:
        if item.masvs_category:
            by_masvs[item.masvs_category].append(item)
    for masvs, items in by_masvs.items():
        if len(items) < 2:
            continue
        for i in range(min(len(items) - 1, 8)):
            add_edge(
                items[i],
                items[i + 1],
                "shared_masvs_domain",
                "Low",
                is_inferred=True,
                evidence=f"Potential correlation: both relate to {masvs} controls",
            )

    return edges
