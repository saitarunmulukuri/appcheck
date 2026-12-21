import json
from pathlib import Path
from typing import Annotated, Literal

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    HTTPException,
    Query,
    Response,
    UploadFile,
    status,
)
from fastapi.responses import JSONResponse
from redis.exceptions import RedisError
from rq import Queue
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.database.session import get_db
from app.models.finding import Finding
from app.models.scan import Scan
from app.models.scan_status import ScanStatus
from app.rules.assessment import assess_payment_rules, masvs_coverage
from app.schemas.assessment import PaymentAssessmentResponse, PaymentRuleResultResponse
from app.schemas.finding import FindingListResponse, FindingResponse
from app.schemas.scan import (
    ScanListResponse,
    ScanResponse,
    ScanSummaryResponse,
    TriggeringFinding,
    empty_severity_counts,
)
from app.services import apk_validation, scan_service, storage
from app.services.apk_validation import ApkValidationError
from app.services.mobsf_client import MobsfClient
from app.services.readiness import check_mobsf
from app.services.risk_service import assess_risk
from app.services.scan_service import DuplicateScanError
from app.workers.queue import get_queue
from app.workers.scan_worker import run_scan

router = APIRouter(tags=["scans"])

JOB_TIMEOUT_SECONDS = 3600


def _severity_counts(db: Session, scan_ids: list[str]) -> dict[str, dict[str, int]]:
    """Return zero-filled severity counts for each requested scan id."""
    if not scan_ids:
        return {}
    rows = db.execute(
        select(Finding.scan_id, Finding.severity, func.count())
        .where(Finding.scan_id.in_(scan_ids))
        .group_by(Finding.scan_id, Finding.severity)
    ).all()
    result = {scan_id: empty_severity_counts() for scan_id in scan_ids}
    for scan_id, severity, count in rows:
        result[str(scan_id)][str(severity)] = int(count)
    return result


@router.post(
    "",
    response_model=ScanResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Upload a single APK and queue a scan",
)
def create_scan(
    file: Annotated[UploadFile, File()],
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    queue: Annotated[Queue, Depends(get_queue)],
    background_tasks: BackgroundTasks,
) -> ScanResponse:
    """Validate an APK upload, store it privately and create a queued scan."""
    if not check_mobsf(settings.mobsf_base_url, settings.mobsf_api_key.get_secret_value()):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "The APK scanner is unavailable, so this scan could not start. "
                "Check the system status in Settings."
            ),
        )
    pending: storage.PendingUpload | None = None
    try:
        filename = apk_validation.validate_filename(file.filename)
        pending = storage.save_to_temp(
            file.file,
            max_size_bytes=settings.max_apk_size_bytes,
            temp_dir=Path(settings.upload_dir),
        )
        apk_validation.inspect_apk(
            pending.temp_path,
            max_entries=settings.max_zip_entries,
            max_uncompressed_bytes=settings.max_zip_uncompressed_bytes,
        )
        storage.store(pending, Path(settings.upload_dir))
        scan = scan_service.create_scan(
            db,
            sha256=pending.sha256,
            filename=filename,
            size_bytes=pending.size_bytes,
        )
    except ApkValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    except DuplicateScanError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "message": "A scan for this APK already exists",
                "scan_id": exc.scan.id,
                "status": exc.scan.status,
            },
        ) from exc
    finally:
        if pending is not None:
            storage.discard(pending)

    try:
        queue.enqueue(run_scan, scan.id, job_id=scan.id, job_timeout=JOB_TIMEOUT_SECONDS)
    except (RedisError, OSError) as exc:
        if not settings.sync_fallback:
            db.delete(scan)
            db.commit()
            remaining = db.scalar(
                select(func.count()).select_from(Scan).where(Scan.sha256 == scan.sha256)
            )
            if remaining == 0:
                (Path(settings.upload_dir) / f"{scan.sha256}.apk").unlink(missing_ok=True)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="The scan queue is unavailable",
            ) from exc
        # No background worker in this environment: run the real scan in the
        # API process after the response, exactly like the evidence fallback.
        background_tasks.add_task(run_scan, scan.id)

    return ScanResponse.from_scan(scan)


@router.get(
    "",
    response_model=ScanListResponse,
    summary="List scans with pagination, status filter and sort",
)
def list_scans(
    db: Annotated[Session, Depends(get_db)],
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
    status_filter: Annotated[ScanStatus | None, Query(alias="status")] = None,
    sort: Annotated[Literal["created_at", "-created_at"], Query()] = "-created_at",
) -> ScanListResponse:
    """Return one page of scans, newest first by default."""
    query = select(Scan)
    count_query = select(func.count()).select_from(Scan)
    if status_filter is not None:
        query = query.where(Scan.status == status_filter.value)
        count_query = count_query.where(Scan.status == status_filter.value)

    order = Scan.created_at.asc() if sort == "created_at" else Scan.created_at.desc()
    query = query.order_by(order, Scan.id).offset((page - 1) * page_size).limit(page_size)

    total = db.scalar(count_query) or 0
    items = db.scalars(query).all()
    counts = _severity_counts(db, [scan.id for scan in items])
    return ScanListResponse(
        items=[ScanResponse.from_scan(scan, counts.get(scan.id)) for scan in items],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/{scan_id}",
    response_model=ScanResponse,
    summary="Get a scan's status and timestamps",
)
def read_scan(
    scan_id: str,
    db: Annotated[Session, Depends(get_db)],
) -> ScanResponse:
    """Return one scan or 404 when the identifier is unknown."""
    scan = scan_service.get_scan(db, scan_id)
    if scan is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Scan not found",
        )
    counts = _severity_counts(db, [scan.id])
    return ScanResponse.from_scan(scan, counts.get(scan.id))


@router.get(
    "/{scan_id}/summary",
    response_model=ScanSummaryResponse,
    summary="Indicative risk level for a scan",
)
def read_summary(
    scan_id: str,
    db: Annotated[Session, Depends(get_db)],
) -> ScanSummaryResponse:
    """Return the documented risk rule's result, counts and triggers."""
    scan = scan_service.get_scan(db, scan_id)
    if scan is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Scan not found",
        )
    findings = db.scalars(select(Finding).where(Finding.scan_id == scan_id)).all()
    assessment = assess_risk(findings)
    counts: dict[str, int] = {level: 0 for level in ("Critical", "High", "Medium", "Low", "Info")}
    for finding in findings:
        counts[finding.severity] = counts.get(finding.severity, 0) + 1
    return ScanSummaryResponse(
        scan_id=scan_id,
        label="indicative risk level",
        risk_level=assessment.risk_level,
        severity_counts=counts,
        triggering_findings=[
            TriggeringFinding(id=f.id, severity=f.severity, title=f.title)
            for f in assessment.triggering_findings
        ],
    )


@router.get(
    "/{scan_id}/assessment",
    response_model=PaymentAssessmentResponse,
    summary="Payment-application assessment and MASVS coverage",
)
def read_assessment(
    scan_id: str,
    db: Annotated[Session, Depends(get_db)],
) -> PaymentAssessmentResponse:
    """Evaluate the documented payment rules against a scan's findings."""
    scan = scan_service.get_scan(db, scan_id)
    if scan is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Scan not found",
        )
    findings = db.scalars(select(Finding).where(Finding.scan_id == scan_id)).all()
    results = assess_payment_rules(findings)
    return PaymentAssessmentResponse(
        scan_id=scan_id,
        label="indicative assessment",
        rules=[
            PaymentRuleResultResponse(
                id=result.rule.id,
                title=result.rule.title,
                masvs=result.rule.masvs,
                support=result.rule.support,
                status=result.status,
                finding_ids=result.finding_ids,
            )
            for result in results
        ],
        masvs_coverage=masvs_coverage(findings),
    )


@router.get(
    "/{scan_id}/findings",
    response_model=FindingListResponse,
    summary="List a scan's findings with severity filter and pagination",
)
def list_findings(
    scan_id: str,
    db: Annotated[Session, Depends(get_db)],
    severity: Annotated[
        Literal["Critical", "High", "Medium", "Low", "Info"] | None,
        Query(),
    ] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> FindingListResponse:
    """Return one page of findings for a scan, highest severity first."""
    scan = scan_service.get_scan(db, scan_id)
    if scan is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Scan not found",
        )

    query = select(Finding).where(Finding.scan_id == scan_id)
    count_query = select(func.count()).select_from(Finding).where(Finding.scan_id == scan_id)
    if severity is not None:
        query = query.where(Finding.severity == severity)
        count_query = count_query.where(Finding.severity == severity)

    severity_order = case(
        (Finding.severity == "Critical", 0),
        (Finding.severity == "High", 1),
        (Finding.severity == "Medium", 2),
        (Finding.severity == "Low", 3),
        else_=4,
    )
    query = (
        query.order_by(severity_order, Finding.id).offset((page - 1) * page_size).limit(page_size)
    )

    total = db.scalar(count_query) or 0
    items = db.scalars(query).all()
    rows = db.execute(
        select(Finding.severity, func.count())
        .where(Finding.scan_id == scan_id)
        .group_by(Finding.severity)
    ).all()
    counts = {str(severity): int(count) for severity, count in rows}
    severity_counts = {
        level: counts.get(level, 0) for level in ("Critical", "High", "Medium", "Low", "Info")
    }
    return FindingListResponse(
        items=[FindingResponse.from_finding(finding) for finding in items],
        total=total,
        page=page,
        page_size=page_size,
        severity_counts=severity_counts,
    )


@router.get(
    "/{scan_id}/report",
    summary="Get the raw MobSF JSON report stored for a scan",
)
def read_report(
    scan_id: str,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> JSONResponse:
    """Return the stored report or 404 when it is not available."""
    scan = scan_service.get_scan(db, scan_id)
    if scan is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Scan not found",
        )
    report_path = Path(settings.reports_dir) / f"{scan.id}.json"
    if not report_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Report not available",
        )
    try:
        content = json.loads(report_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Stored report is not valid JSON",
        ) from exc
    return JSONResponse(content=content)


@router.delete(
    "/{scan_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a scan and its stored files",
)
def delete_scan(
    scan_id: str,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> Response:
    """Remove the scan row, its APK and report, and MobSF's copy if present."""
    scan = scan_service.get_scan(db, scan_id)
    if scan is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Scan not found",
        )

    report_path = Path(settings.reports_dir) / f"{scan.id}.json"
    mobsf_md5 = _read_mobsf_md5(report_path)
    if mobsf_md5 is not None:
        client = MobsfClient(
            settings.mobsf_base_url,
            settings.mobsf_api_key.get_secret_value(),
        )
        try:
            client.delete_scan(mobsf_md5)
        except Exception:
            # MobSF's copy is best effort; PayShield's own data is still removed.
            pass
        finally:
            client.close()

    sha256 = scan.sha256
    db.delete(scan)
    db.commit()
    report_path.unlink(missing_ok=True)
    remaining = db.scalar(select(func.count()).select_from(Scan).where(Scan.sha256 == sha256))
    if remaining == 0:
        (Path(settings.upload_dir) / f"{sha256}.apk").unlink(missing_ok=True)

    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _read_mobsf_md5(report_path: Path) -> str | None:
    """Read MobSF's MD5 scan hash from a stored report, when available."""
    if not report_path.is_file():
        return None
    try:
        data = json.loads(report_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    value = data.get("md5") if isinstance(data, dict) else None
    return value if isinstance(value, str) and value else None
