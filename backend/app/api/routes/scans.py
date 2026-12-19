from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.database.session import get_db
from app.schemas.scan import ScanResponse
from app.services import apk_validation, scan_service, storage
from app.services.apk_validation import ApkValidationError
from app.services.scan_service import DuplicateScanError

router = APIRouter(tags=["scans"])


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
) -> ScanResponse:
    """Validate an APK upload, store it privately and create a queued scan."""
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

    return ScanResponse.from_scan(scan)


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
    return ScanResponse.from_scan(scan)
