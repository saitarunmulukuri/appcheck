import json
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from app.core.config import Settings, get_settings
from app.database.session import SessionLocal
from app.models.scan import Scan
from app.models.scan_status import ScanStatus
from app.services.findings_service import replace_findings
from app.services.mobsf_client import MobsfClient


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
    """RQ job: scan one stored APK with MobSF and store the raw report."""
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
            client = build_client(settings)
            try:
                file_hash = client.upload_apk(apk_path)
                client.start_scan(file_hash)
                report_text = client.fetch_json_report(file_hash)
            finally:
                client.close()

            set_status(ScanStatus.PROCESSING_FINDINGS)
            reports_dir = Path(settings.reports_dir)
            reports_dir.mkdir(parents=True, exist_ok=True)
            (reports_dir / f"{scan.id}.json").write_text(report_text, encoding="utf-8")

            metadata = extract_metadata(report_text)
            scan.application_name = metadata.application_name
            scan.package_name = metadata.package_name
            scan.version_name = metadata.version_name
            scan.version_code = metadata.version_code

            replace_findings(session, scan.id, report_text)
            scan.updated_at = _utcnow()
            scan.status = ScanStatus.COMPLETED.value
            session.commit()
        except Exception as exc:
            scan.status = ScanStatus.FAILED.value
            scan.error = f"{type(exc).__name__}: {exc}"[:1000]
            scan.updated_at = _utcnow()
            session.commit()
            raise
