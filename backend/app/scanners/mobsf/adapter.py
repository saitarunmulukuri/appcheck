import json
import time
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx

from app.scanners.base import EngineStatus, PermissionObservation, ScannerResult, clean_text
from app.scanners.mobsf.normaliser import normalise_mobsf_report
from app.scanners.mobsf.permissions import extract_mobsf_permissions
from app.services.mobsf_client import MobsfClient, MobsfError
from app.services.readiness import check_mobsf


def _extract_mobsf_metadata(report_text: str) -> tuple[dict[str, Any], str | None]:
    try:
        data = json.loads(report_text)
    except json.JSONDecodeError:
        return {}, None
    if not isinstance(data, dict):
        return {}, None

    version_code: int | None = None
    raw_code = data.get("version_code")
    try:
        if raw_code not in (None, ""):
            version_code = int(str(raw_code))
    except (TypeError, ValueError):
        version_code = None

    metadata = {
        "application_name": clean_text(data.get("app_name")) or None,
        "package_name": clean_text(data.get("package_name")) or None,
        "version_name": clean_text(data.get("version_name")) or None,
        "version_code": version_code,
        "md5": clean_text(data.get("md5")) or None,
    }
    mobsf_version = clean_text(data.get("version")) or clean_text(data.get("mobsf_version")) or None
    return metadata, mobsf_version


def _extract_permissions(report_text: str) -> list[PermissionObservation]:
    try:
        data = json.loads(report_text)
    except json.JSONDecodeError:
        return []
    if not isinstance(data, dict):
        return []
    section = data.get("permissions")
    if not isinstance(section, dict):
        return []
    return extract_mobsf_permissions(section)


class MobsfScannerAdapter:
    """MobSF implementation of the ScannerAdapter interface."""

    engine_name = "mobsf"
    engine_version: str | None = "MobSF REST API"

    def __init__(
        self,
        base_url: str,
        api_key: str,
        *,
        scan_timeout: float = 1800.0,
        client_factory: Callable[[], Any] | None = None,
    ) -> None:
        self._base_url = base_url
        self._api_key = api_key
        self._scan_timeout = scan_timeout
        self._client_factory = client_factory

    def is_available(self) -> bool:
        """Check whether MobSF accepts API requests."""
        return check_mobsf(self._base_url, self._api_key)

    def scan_apk(self, apk_path: Path) -> ScannerResult:
        """Upload, scan, and normalise findings from MobSF."""
        started_at = datetime.now(UTC)
        t0 = time.monotonic()

        if self._client_factory is None:
            if not self._api_key or not self._base_url:
                completed_at = datetime.now(UTC)
                return ScannerResult(
                    engine=self.engine_name,
                    engine_version=self.engine_version,
                    status=EngineStatus.UNAVAILABLE,
                    started_at=started_at,
                    completed_at=completed_at,
                    duration_ms=int((time.monotonic() - t0) * 1000),
                    errors=["MobSF URL or API key is not configured."],
                )

            if not self.is_available():
                completed_at = datetime.now(UTC)
                return ScannerResult(
                    engine=self.engine_name,
                    engine_version=self.engine_version,
                    status=EngineStatus.UNAVAILABLE,
                    started_at=started_at,
                    completed_at=completed_at,
                    duration_ms=int((time.monotonic() - t0) * 1000),
                    errors=["MobSF service is not reachable at the configured URL."],
                )

        try:
            client = (
                self._client_factory()
                if callable(self._client_factory)
                else MobsfClient(
                    self._base_url,
                    self._api_key,
                    scan_timeout=self._scan_timeout,
                )
            )
            try:
                file_hash = client.upload_apk(apk_path)
                client.start_scan(file_hash)
                report_text = client.fetch_json_report(file_hash)
            finally:
                client.close()
        except (MobsfError, httpx.HTTPError, OSError) as exc:
            completed_at = datetime.now(UTC)
            return ScannerResult(
                engine=self.engine_name,
                engine_version=self.engine_version,
                status=EngineStatus.FAILED,
                started_at=started_at,
                completed_at=completed_at,
                duration_ms=int((time.monotonic() - t0) * 1000),
                errors=[f"{type(exc).__name__}: {exc}"],
            )

        completed_at = datetime.now(UTC)
        metadata, report_version = _extract_mobsf_metadata(report_text)
        findings = normalise_mobsf_report(report_text)
        permissions = _extract_permissions(report_text)
        return ScannerResult(
            engine=self.engine_name,
            engine_version=report_version or self.engine_version,
            status=EngineStatus.COMPLETED,
            started_at=started_at,
            completed_at=completed_at,
            duration_ms=int((time.monotonic() - t0) * 1000),
            raw_report=report_text,
            findings=findings,
            permissions=permissions,
            metadata=metadata,
        )
