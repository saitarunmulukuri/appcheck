import json
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from app.core.config import Settings, get_settings
from app.database.session import SessionLocal
from app.models.scan import Scan
from app.models.scan_status import ScanStatus
from app.scanners.androguard.adapter import AndroguardScannerAdapter
from app.scanners.base import ScannerAdapter
from app.scanners.mobsf.adapter import MobsfScannerAdapter
from app.scanners.quark.adapter import QuarkScannerAdapter
from app.services.mobsf_client import MobsfClient
from app.services.orchestrator import run_three_engine_scan


@dataclass(frozen=True)
class AppMetadata:
    """App identity fields read from a MobSF report."""

    application_name: str | None
    package_name: str | None
    version_name: str | None
    version_code: int | None


def _utcnow() -> datetime:
    return datetime.now(UTC)


def build_client(settings: Settings) -> MobsfClient:
    """Create the MobSF client for a worker run (patchable in tests)."""
    return MobsfClient(
        settings.mobsf_base_url,
        settings.mobsf_api_key.get_secret_value(),
    )


_DEFAULT_BUILD_CLIENT = build_client


def build_scanners(settings: Settings) -> list[ScannerAdapter]:
    """Build all registered scanners for worker execution (patchable in tests)."""
    client_factory = (
        (lambda: build_client(settings)) if build_client is not _DEFAULT_BUILD_CLIENT else None
    )
    return [
        MobsfScannerAdapter(
            settings.mobsf_base_url,
            settings.mobsf_api_key.get_secret_value(),
            scan_timeout=float(max(settings.engine_timeout_seconds, 1800)),
            client_factory=client_factory,
        ),
        AndroguardScannerAdapter(),
        QuarkScannerAdapter(
            rules_dir=settings.quark_rules_dir,
            timeout_seconds=settings.engine_timeout_seconds,
        ),
    ]


def extract_metadata(report_text: str) -> AppMetadata:
    """Pull app metadata from a MobSF report; missing values stay None."""
    try:
        data = json.loads(report_text)
    except json.JSONDecodeError:
        return AppMetadata(None, None, None, None)
    if not isinstance(data, dict):
        return AppMetadata(None, None, None, None)

    def clean(key: str) -> str | None:
        value = data.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
        return None

    raw_code = data.get("version_code")
    version_code: int | None = None
    try:
        if raw_code not in (None, ""):
            version_code = int(str(raw_code))
    except (TypeError, ValueError):
        version_code = None

    return AppMetadata(
        application_name=clean("app_name"),
        package_name=clean("package_name"),
        version_name=clean("version_name"),
        version_code=version_code,
    )


def run_scan(scan_id: str) -> None:
    """RQ job: validate APK and orchestrate MobSF, Androguard, and Quark Engine."""
    settings = get_settings()
    with SessionLocal() as session:
        scan = session.get(Scan, scan_id)
        if scan is None:
            return

        def set_status(value: ScanStatus) -> None:
            scan.status = value.value
            scan.updated_at = _utcnow()
            session.commit()

        apk_path = Path(settings.upload_dir) / f"{scan.sha256}.apk"
        try:
            set_status(ScanStatus.VALIDATING)
            if not apk_path.is_file():
                raise FileNotFoundError("The stored APK for this scan is missing")

            set_status(ScanStatus.SCANNING)
            scanners = build_scanners(settings)
            run_three_engine_scan(
                session,
                scan,
                apk_path,
                scanners,
                reports_dir=Path(settings.reports_dir),
            )
        except Exception as exc:
            scan.status = ScanStatus.FAILED.value
            scan.error = f"{type(exc).__name__}: {exc}"[:1000]
            scan.updated_at = _utcnow()
            session.commit()
            raise
