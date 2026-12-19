import hashlib
import os
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO

from fastapi import status

from app.services.apk_validation import ApkValidationError

CHUNK_SIZE = 1024 * 1024


@dataclass(frozen=True)
class PendingUpload:
    """An upload saved to a temporary file, hashed while streaming."""

    temp_path: Path
    sha256: str
    size_bytes: int


def save_to_temp(stream: BinaryIO, *, max_size_bytes: int, temp_dir: Path) -> PendingUpload:
    """Stream an upload to disk with a hard size limit, hashing as it goes."""
    temp_dir.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256()
    size = 0

    fd, temp_name = tempfile.mkstemp(dir=temp_dir, suffix=".part")
    temp_path = Path(temp_name)
    try:
        with os.fdopen(fd, "wb") as handle:
            while chunk := stream.read(CHUNK_SIZE):
                size += len(chunk)
                if size > max_size_bytes:
                    raise ApkValidationError(
                        f"The APK exceeds the {max_size_bytes} byte limit",
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    )
                digest.update(chunk)
                handle.write(chunk)
        if size == 0:
            raise ApkValidationError("The uploaded file is empty")
    except BaseException:
        temp_path.unlink(missing_ok=True)
        raise

    return PendingUpload(temp_path=temp_path, sha256=digest.hexdigest(), size_bytes=size)


def store(pending: PendingUpload, upload_dir: Path, *, suffix: str = ".apk") -> Path:
    """Move a validated upload to its content-addressed final path."""
    upload_dir.mkdir(parents=True, exist_ok=True)
    final_path = upload_dir / f"{pending.sha256}{suffix}"
    if final_path.exists():
        pending.temp_path.unlink(missing_ok=True)
        return final_path
    os.replace(pending.temp_path, final_path)
    return final_path


def discard(pending: PendingUpload) -> None:
    """Remove the temporary file if it still exists."""
    pending.temp_path.unlink(missing_ok=True)
