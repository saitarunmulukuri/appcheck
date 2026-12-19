import zipfile
from dataclasses import dataclass
from pathlib import Path, PurePosixPath

from fastapi import status

ANDROID_MANIFEST = "AndroidManifest.xml"


class ApkValidationError(Exception):
    """A rejected upload, carrying the HTTP status PayShield should return."""

    def __init__(
        self,
        detail: str,
        status_code: int = status.HTTP_422_UNPROCESSABLE_ENTITY,
    ) -> None:
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


@dataclass(frozen=True)
class ApkInspection:
    """Structural facts read from a validated APK archive."""

    entry_count: int
    uncompressed_bytes: int


def validate_filename(filename: str | None) -> str:
    """Check the client-supplied filename before reading any content."""
    if not filename:
        raise ApkValidationError("A filename is required")
    if "/" in filename or "\\" in filename or filename in {".", ".."} or ".." in filename:
        raise ApkValidationError("Path traversal is not allowed in the filename")
    if not filename.lower().endswith(".apk"):
        raise ApkValidationError(
            "Only single .apk files are supported",
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
        )
    return filename


def _is_unsafe_entry(name: str) -> bool:
    if name.startswith("/") or "\\" in name:
        return True
    return any(part == ".." for part in PurePosixPath(name).parts)


def inspect_apk(
    path: Path,
    *,
    max_entries: int,
    max_uncompressed_bytes: int,
) -> ApkInspection:
    """Validate the archive structure without extracting or executing it."""
    if not zipfile.is_zipfile(path):
        raise ApkValidationError("The file is not a valid ZIP/APK archive")

    try:
        with zipfile.ZipFile(path) as archive:
            infos = archive.infolist()

            if any(info.flag_bits & 0x1 for info in infos):
                raise ApkValidationError("Encrypted archives are not supported")

            if len(infos) > max_entries:
                raise ApkValidationError(
                    f"The archive has too many entries ({len(infos)} > {max_entries})"
                )

            names = [info.filename for info in infos]
            if any(_is_unsafe_entry(name) for name in names):
                raise ApkValidationError("The archive contains an unsafe path entry")

            total_uncompressed = sum(info.file_size for info in infos)
            if total_uncompressed > max_uncompressed_bytes:
                raise ApkValidationError("The archive expands beyond the allowed uncompressed size")

            if ANDROID_MANIFEST not in names:
                raise ApkValidationError(f"{ANDROID_MANIFEST} is missing")
    except ApkValidationError:
        raise
    except (zipfile.BadZipFile, OSError, RuntimeError) as exc:
        raise ApkValidationError(
            f"The ZIP archive could not be read: {type(exc).__name__}"
        ) from exc

    return ApkInspection(entry_count=len(infos), uncompressed_bytes=total_uncompressed)
