from collections import defaultdict
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.evidence import EvidenceImport, Transaction
from app.models.finding import Finding
from app.models.fraud import FraudFlag
from app.models.scan import Scan
from app.models.scan_status import ScanStatus
from app.schemas.overview import (
    AppOverviewResponse,
    EvidenceOverviewResponse,
    OverviewResponse,
)
from app.schemas.scan import ScanResponse, empty_severity_counts
from app.services.risk_service import assess_risk

router = APIRouter(tags=["overview"])

RECENT_SCAN_LIMIT = 5
ACTIVE_STATUSES = {
    ScanStatus.QUEUED.value,
    ScanStatus.VALIDATING.value,
    ScanStatus.SCANNING.value,
    ScanStatus.PROCESSING_FINDINGS.value,
}


def _counts_by_scan(db: Session) -> dict[str, dict[str, int]]:
    """Map each scan id with findings to its zero-filled severity counts."""
    rows = db.execute(
        select(Finding.scan_id, Finding.severity, func.count()).group_by(
            Finding.scan_id, Finding.severity
        )
    ).all()
    counts: dict[str, dict[str, int]] = defaultdict(empty_severity_counts)
    for scan_id, severity, count in rows:
        counts[str(scan_id)][str(severity)] = int(count)
    return dict(counts)


def _app_key(scan: Scan) -> str:
    return scan.package_name or scan.application_name or scan.filename


@router.get(
    "/overview",
    response_model=OverviewResponse,
    summary="Dashboard totals across scans and evidence imports",
)
def read_overview(db: Annotated[Session, Depends(get_db)]) -> OverviewResponse:
    """Aggregate real scan and evidence rows for the dashboard."""
    scans = list(db.scalars(select(Scan).order_by(Scan.created_at.desc(), Scan.id.desc())).all())
    counts_by_scan = _counts_by_scan(db)

    grouped: dict[str, list[Scan]] = {}
    for scan in scans:
        grouped.setdefault(_app_key(scan), []).append(scan)

    apps: list[AppOverviewResponse] = []
    totals = empty_severity_counts()
    for key, group in grouped.items():
        latest = group[0]
        completed = next(
            (scan for scan in group if scan.status == ScanStatus.COMPLETED.value), None
        )
        completed_counts = (
            counts_by_scan.get(completed.id, empty_severity_counts())
            if completed
            else empty_severity_counts()
        )
        risk_level: str | None = None
        if completed is not None:
            findings = list(
                db.scalars(select(Finding).where(Finding.scan_id == completed.id)).all()
            )
            risk_level = assess_risk(findings).risk_level
        for level, count in completed_counts.items():
            totals[level] = totals.get(level, 0) + count
        latest_counts = counts_by_scan.get(latest.id, empty_severity_counts())
        apps.append(
            AppOverviewResponse(
                key=key,
                name=latest.application_name or latest.filename,
                package_name=latest.package_name,
                latest_scan=ScanResponse.from_scan(latest, latest_counts),
                scan_count=len(group),
                latest_completed_scan=(
                    ScanResponse.from_scan(completed, completed_counts) if completed else None
                ),
                risk_level=risk_level,
                severity_counts=empty_severity_counts() | completed_counts,
            )
        )

    evidence = EvidenceOverviewResponse(
        imports=int(db.scalar(select(func.count()).select_from(EvidenceImport)) or 0),
        transactions=int(db.scalar(select(func.count()).select_from(Transaction)) or 0),
        indicators=int(db.scalar(select(func.count()).select_from(FraudFlag)) or 0),
    )
    return OverviewResponse(
        scans_total=len(scans),
        scans_completed=sum(1 for scan in scans if scan.status == ScanStatus.COMPLETED.value),
        scans_active=sum(1 for scan in scans if scan.status in ACTIVE_STATUSES),
        scans_failed=sum(1 for scan in scans if scan.status == ScanStatus.FAILED.value),
        apps_total=len(apps),
        severity_counts=totals,
        recent_scans=[
            ScanResponse.from_scan(scan, counts_by_scan.get(scan.id))
            for scan in scans[:RECENT_SCAN_LIMIT]
        ],
        apps=apps,
        evidence=evidence,
    )
