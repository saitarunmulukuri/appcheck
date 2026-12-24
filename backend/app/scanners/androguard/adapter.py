import json
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import loguru
from androguard import __version__ as ANDROGUARD_VERSION
from androguard.misc import AnalyzeAPK

from app.scanners.androguard.dex_analyser import analyse_dex
from app.scanners.androguard.manifest_analyser import analyse_manifest, extract_apk_structure
from app.scanners.androguard.permission_analyser import analyse_permissions
from app.scanners.base import EngineStatus, NormalisedFinding, ScannerResult

loguru.logger.disable("androguard")


class AndroguardScannerAdapter:
    """Androguard implementation of the ScannerAdapter interface."""

    engine_name = "androguard"
    engine_version: str = ANDROGUARD_VERSION

    def is_available(self) -> bool:
        """Return True because Androguard runs in-process without external services."""
        return True

    def scan_apk(self, apk_path: Path) -> ScannerResult:
        """Inspect APK metadata, AndroidManifest.xml, permissions, and DEX bytecode."""
        started_at = datetime.now(UTC)
        t0 = time.monotonic()

        if not apk_path.is_file():
            completed_at = datetime.now(UTC)
            return ScannerResult(
                engine=self.engine_name,
                engine_version=self.engine_version,
                status=EngineStatus.FAILED,
                started_at=started_at,
                completed_at=completed_at,
                duration_ms=int((time.monotonic() - t0) * 1000),
                errors=[f"APK file not found: {apk_path.name}"],
            )

        try:
            apk, _dex_list, analysis = AnalyzeAPK(str(apk_path))
            structure = extract_apk_structure(apk)
            manifest_findings = analyse_manifest(apk, structure)
            dex_output = analyse_dex(analysis)
            permissions = analyse_permissions(apk, dex_output.permission_api_refs)
        except Exception as exc:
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

        findings: list[NormalisedFinding] = manifest_findings + dex_output.findings
        metadata: dict[str, Any] = {**structure, **dex_output.stats}
        raw_payload = json.dumps(
            {
                "engine": self.engine_name,
                "version": self.engine_version,
                "structure": structure,
                "dex_stats": dex_output.stats,
                "finding_count": len(findings),
                "permission_count": len(permissions),
            },
            default=str,
        )
        completed_at = datetime.now(UTC)
        return ScannerResult(
            engine=self.engine_name,
            engine_version=self.engine_version,
            status=EngineStatus.COMPLETED,
            started_at=started_at,
            completed_at=completed_at,
            duration_ms=int((time.monotonic() - t0) * 1000),
            raw_report=raw_payload,
            findings=findings,
            permissions=permissions,
            metadata=metadata,
        )
