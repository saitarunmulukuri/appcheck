from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.models.finding import Finding
from app.scanners.normaliser import normalise_report


def replace_findings(session: Session, scan_id: str, report_text: str) -> int:
    """Replace a scan's findings from its report; safe to re-run."""
    normalised = normalise_report(report_text)
    session.execute(delete(Finding).where(Finding.scan_id == scan_id))
    for item in normalised:
        session.add(
            Finding(
                scan_id=scan_id,
                title=item.title[:255],
                description=item.description,
                severity=item.severity.value,
                confidence=item.confidence.value,
                category=item.category,
                masvs_category=item.masvs_category,
                evidence=item.evidence,
                file_path=item.file_path,
                recommendation=item.recommendation,
                verification_status=item.verification_status,
                source="mobsf",
            )
        )
    session.commit()
    return len(normalised)
