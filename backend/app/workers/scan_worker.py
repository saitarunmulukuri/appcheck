from datetime import UTC, datetime
from pathlib import Path

from app.core.config import Settings, get_settings
from app.database.session import SessionLocal
from app.models.scan import Scan
from app.models.scan_status import ScanStatus
from app.services.mobsf_client import MobsfClient


def _utcnow() -> datetime:
    return datetime.now(UTC)


def build_client(settings: Settings) -> MobsfClient:
    """Create the MobSF client for a worker run (patchable in tests)."""
    return MobsfClient(
        settings.mobsf_base_url,
        settings.mobsf_api_key.get_secret_value(),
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

            reports_dir = Path(settings.reports_dir)
            reports_dir.mkdir(parents=True, exist_ok=True)
            (reports_dir / f"{scan.id}.json").write_text(report_text, encoding="utf-8")

            set_status(ScanStatus.COMPLETED)
        except Exception as exc:
            scan.status = ScanStatus.FAILED.value
            scan.error = f"{type(exc).__name__}: {exc}"[:1000]
            scan.updated_at = _utcnow()
            session.commit()
            raise
