import json
from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.finding import Finding
from app.models.finding_relationship import FindingRelationship
from app.models.scan import Scan
from app.models.scan_engine import ScanEngineExecution
from app.models.scan_permission import ScanPermission
from app.scanners.base import EngineStatus, ScannerResult
from app.scanners.correlation import correlate_findings, deduplicate_findings, merge_permissions
from app.scanners.normaliser import normalise_report
from app.services.risk_service import assess_risk


def _finding_row(
    scan_id: str,
    item: object,
    *,
    now: datetime,
    fingerprint: str | None = None,
    contributing: tuple[str, ...] = (),
) -> Finding:
    # Accept NormalisedFinding objects cleanly.
    from app.scanners.base import NormalisedFinding

    assert isinstance(item, NormalisedFinding)
    engines = list(contributing or item.contributing_engines or (item.source,))
    return Finding(
        scan_id=scan_id,
        title=item.title[:255],
        description=item.description,
        severity=item.severity.value,
        confidence=item.confidence.value,
        category=item.category,
        masvs_category=item.masvs_category,
        evidence=item.evidence,
        file_path=item.file_path[:512] if item.file_path else None,
        recommendation=item.recommendation,
        verification_status=item.verification_status,
        source=item.source,
        source_rule_id=item.source_rule_id[:128] if item.source_rule_id else None,
        affected_component=item.affected_component[:255] if item.affected_component else None,
        affected_class=item.affected_class[:255] if item.affected_class else None,
        affected_method=item.affected_method[:255] if item.affected_method else None,
        permission_name=item.permission_name[:128] if item.permission_name else None,
        references_json=json.dumps(list(item.references)) if item.references else None,
        fingerprint=fingerprint or item.resolved_fingerprint(),
        contributing_engines_json=json.dumps(engines),
        first_detected_at=now,
    )


def replace_findings(
    session: Session, scan_id: str, report_text: str, *, engine: str = "mobsf"
) -> int:
    """Replace a scan's findings from one report; safe to re-run."""
    now = datetime.now(UTC)
    normalised = deduplicate_findings(normalise_report(report_text, engine=engine))
    session.execute(delete(FindingRelationship).where(FindingRelationship.scan_id == scan_id))
    session.execute(delete(Finding).where(Finding.scan_id == scan_id))

    persisted: list[Finding] = []
    for item in normalised:
        row = _finding_row(scan_id, item, now=now)
        session.add(row)
        persisted.append(row)
    session.flush()

    for rel in correlate_findings(persisted):
        session.add(
            FindingRelationship(
                scan_id=scan_id,
                source_finding_id=rel.source_finding_id,
                target_finding_id=rel.target_finding_id,
                relationship_type=rel.relationship_type,
                confidence=rel.confidence,
                is_inferred=rel.is_inferred,
                evidence=rel.evidence,
            )
        )

    scan = session.get(Scan, scan_id)
    if scan is not None:
        engines = list(
            session.scalars(
                select(ScanEngineExecution).where(ScanEngineExecution.scan_id == scan_id)
            ).all()
        )
        assessment = assess_risk(persisted, engines)
        scan.risk_score = assessment.score
        scan.risk_grade = assessment.grade
        scan.risk_level = assessment.risk_level
        scan.scan_completeness = assessment.scan_completeness

    session.commit()
    return len(normalised)


def persist_multi_engine_results(
    session: Session,
    scan: Scan,
    results: Sequence[ScannerResult],
) -> tuple[int, int, int]:
    """Persist normalised deduplicated findings, permissions, relationships, and risk score."""
    now = datetime.now(UTC)
    raw_findings = [
        finding
        for res in results
        if res.status == EngineStatus.COMPLETED
        for finding in res.findings
    ]
    deduped = deduplicate_findings(raw_findings)

    session.execute(delete(FindingRelationship).where(FindingRelationship.scan_id == scan.id))
    session.execute(delete(ScanPermission).where(ScanPermission.scan_id == scan.id))
    session.execute(delete(Finding).where(Finding.scan_id == scan.id))

    persisted_findings: list[Finding] = []
    for item in deduped:
        row = _finding_row(scan.id, item, now=now)
        session.add(row)
        persisted_findings.append(row)
    session.flush()

    all_permissions = [
        perm for res in results if res.status == EngineStatus.COMPLETED for perm in res.permissions
    ]
    merged_perms = merge_permissions(all_permissions)
    for perm in merged_perms:
        session.add(
            ScanPermission(
                scan_id=scan.id,
                permission_name=perm.name[:128],
                declared=perm.declared,
                granted=None,
                runtime_observed=False,
                sensitive=perm.sensitive,
                purpose=perm.purpose,
                api_usage_detected=perm.api_usage_detected,
                code_evidence=perm.code_evidence,
                recommended_action=perm.recommended_action,
                source_engines_json=json.dumps(list(perm.source_engines)),
            )
        )

    relationships = correlate_findings(persisted_findings)
    for rel in relationships:
        session.add(
            FindingRelationship(
                scan_id=scan.id,
                source_finding_id=rel.source_finding_id,
                target_finding_id=rel.target_finding_id,
                relationship_type=rel.relationship_type,
                confidence=rel.confidence,
                is_inferred=rel.is_inferred,
                evidence=rel.evidence,
            )
        )

    engines = list(
        session.scalars(
            select(ScanEngineExecution).where(ScanEngineExecution.scan_id == scan.id)
        ).all()
    )
    assessment = assess_risk(persisted_findings, engines)
    scan.risk_score = assessment.score
    scan.risk_grade = assessment.grade
    scan.risk_level = assessment.risk_level
    scan.scan_completeness = assessment.scan_completeness

    session.flush()
    return len(persisted_findings), len(merged_perms), len(relationships)
