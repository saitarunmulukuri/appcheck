from app.core.config import Settings
from app.scanners.androguard.adapter import AndroguardScannerAdapter
from app.scanners.base import ScannerAdapter
from app.scanners.mobsf.adapter import MobsfScannerAdapter
from app.scanners.quark.adapter import QuarkScannerAdapter


def build_registered_scanners(settings: Settings) -> list[ScannerAdapter]:
    """Return the configured analysis engines in canonical execution order."""
    return [
        MobsfScannerAdapter(
            settings.mobsf_base_url,
            settings.mobsf_api_key.get_secret_value(),
            scan_timeout=float(max(settings.engine_timeout_seconds, 1800)),
        ),
        AndroguardScannerAdapter(),
        QuarkScannerAdapter(
            rules_dir=settings.quark_rules_dir,
            timeout_seconds=settings.engine_timeout_seconds,
        ),
    ]
