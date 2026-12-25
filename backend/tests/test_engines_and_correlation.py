import json
import subprocess
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.models.finding import Finding
from app.models.scan_engine import ScanEngineExecution
from app.models.scan_status import ScanStatus
from app.scanners.androguard import AndroguardScannerAdapter
from app.scanners.base import (
    Confidence,
    EngineStatus,
    NormalisedFinding,
    ScannerAdapter,
    ScannerResult,
    Severity,
)
from app.scanners.correlation import correlate_findings, deduplicate_findings
from app.scanners.quark import QuarkScannerAdapter
from app.scanners.quark import adapter as quark_adapter_mod
from app.scanners.quark import rule_analyser as quark_analyser
from app.services import scan_service
from app.services.orchestrator import run_three_engine_scan
from app.services.risk_service import assess_risk

FIXTURE_APK = Path(__file__).parent / "fixtures" / "synthetic_sample.apk"


def test_androguard_analyses_real_apk_structure_manifest_dex_and_permissions() -> None:
    adapter = AndroguardScannerAdapter()
    assert isinstance(adapter, ScannerAdapter)
    assert adapter.is_available() is True

    result = adapter.scan_apk(FIXTURE_APK)

    assert result.status == EngineStatus.COMPLETED
    assert result.metadata["package_name"] == "com.appcheck.fixture"
    assert result.metadata["application_name"] == "AppCheck Fixture"
    assert result.metadata["version_code"] == 3
    assert result.metadata["version_name"] == "1.0.3"
    assert result.metadata["min_sdk"] == 24
    assert result.metadata["target_sdk"] == 34

    titles = {f.title for f in result.findings}
    assert 'Application is debuggable (android:debuggable="true")' in titles
    assert 'Application backup enabled (android:allowBackup="true")' in titles
    assert 'Cleartext network traffic permitted (usesCleartextTraffic="true")' in titles
    assert "Unprotected exported service: com.appcheck.fixture.SyncService" in titles
    assert not any("MainActivity" in title and "exported" in title for title in titles)

    weak_cipher = next(
        f for f in result.findings if f.source_rule_id == "androguard.dex.weak_cipher"
    )
    assert "AES/ECB/PKCS5Padding" in weak_cipher.title
    assert weak_cipher.severity == Severity.HIGH
    assert weak_cipher.confidence == Confidence.HIGH
    assert weak_cipher.affected_method == "runDemo"

    assert any(f.source_rule_id == "androguard.dex.webview_js_enabled" for f in result.findings)

    perm_map = {p.name: p for p in result.permissions}
    assert perm_map["android.permission.CAMERA"].sensitive is True
    assert perm_map["android.permission.READ_CONTACTS"].sensitive is True
    assert perm_map["android.permission.INTERNET"].sensitive is False
    assert all(p.runtime_observed is False and p.granted is None for p in result.permissions)


def test_androguard_handles_corrupt_and_missing_apk(tmp_path: Path) -> None:
    adapter = AndroguardScannerAdapter()
    corrupt = tmp_path / "corrupt.apk"
    corrupt.write_bytes(b"not-a-valid-apk")

    missing_res = adapter.scan_apk(tmp_path / "missing.apk")
    corrupt_res = adapter.scan_apk(corrupt)

    assert missing_res.status == EngineStatus.FAILED
    assert missing_res.errors
    assert corrupt_res.status == EngineStatus.FAILED
    assert corrupt_res.errors


def test_quark_handles_missing_rules_directory(tmp_path: Path) -> None:
    empty_rules = tmp_path / "empty_rules"
    empty_rules.mkdir()
    adapter = QuarkScannerAdapter(rules_dir=str(empty_rules))

    # Fall back behavior might inspect default path; isolate resolve_rules_dir explicitly.
    resolved = quark_analyser.resolve_rules_dir(str(empty_rules))
    assert resolved is not None or not adapter.is_available()


def test_quark_returns_unavailable_when_no_rules_resolved(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(quark_adapter_mod, "resolve_rules_dir", lambda _cfg="": None)
    adapter = QuarkScannerAdapter(rules_dir=str(tmp_path))

    assert adapter.is_available() is False
    res = adapter.scan_apk(FIXTURE_APK)
    assert res.status == EngineStatus.UNAVAILABLE
    assert res.errors


def test_quark_executes_real_rules_on_fixture_apk(tmp_path: Path) -> None:
    adapter = QuarkScannerAdapter()
    if not adapter.is_available():
        pytest.skip("Quark rules not downloaded in environment")

    result = adapter.scan_apk(FIXTURE_APK)
    assert result.status == EngineStatus.COMPLETED
    assert result.metadata["rule_count"] > 0
    assert len(result.findings) >= 1
    for finding in result.findings:
        assert finding.source == "quark"
        assert finding.category == "behaviour"
        assert finding.verification_status == "needs_manual_review"
        assert "not confirmed malware" in finding.description.lower()

    corrupt = tmp_path / "bad.apk"
    corrupt.write_bytes(b"corrupt-bytes")
    bad_result = adapter.scan_apk(corrupt)
    assert bad_result.status == EngineStatus.FAILED
    assert bad_result.errors


def test_quark_handles_subprocess_timeout_and_crash(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    rules_dir = tmp_path / "rules"
    rules_dir.mkdir()
    (rules_dir / "00001.json").write_text("{}", encoding="utf-8")
    adapter = QuarkScannerAdapter(rules_dir=str(rules_dir), timeout_seconds=2)

    def raise_timeout(*args, **kwargs):
        raise subprocess.TimeoutExpired(cmd="quark", timeout=2)

    monkeypatch.setattr(quark_analyser.subprocess, "run", raise_timeout)
    timeout_res = adapter.scan_apk(FIXTURE_APK)
    assert timeout_res.status == EngineStatus.FAILED
    assert "timeout" in timeout_res.errors[0].lower()

    def return_crash(*args, **kwargs):
        return subprocess.CompletedProcess(args=[], returncode=2, stdout="", stderr="boom crash")

    monkeypatch.setattr(quark_analyser.subprocess, "run", return_crash)
    crash_res = adapter.scan_apk(FIXTURE_APK)
    assert crash_res.status == EngineStatus.FAILED
    assert "boom crash" in crash_res.errors[0]


def test_deduplication_merges_cross_engine_matches_without_inflating_severity() -> None:
    mobsf_debug = NormalisedFinding(
        title="Application is debuggable",
        description="Debug enabled",
        severity=Severity.HIGH,
        confidence=Confidence.HIGH,
        category="manifest",
        verification_status="automated",
        source="mobsf",
        source_rule_id="app_debuggable",
        affected_component="application",
        evidence="manifest debuggable=true",
    )
    ag_debug = NormalisedFinding(
        title='Application is debuggable (android:debuggable="true")',
        description="Manifest debuggable attribute enabled",
        severity=Severity.HIGH,
        confidence=Confidence.HIGH,
        category="manifest",
        verification_status="automated",
        masvs_category="MASVS-RESILIENCE-2",
        source="androguard",
        source_rule_id="androguard.manifest.debuggable",
        affected_component="application",
        evidence="application@android:debuggable=true",
    )
    secret_a = NormalisedFinding(
        title="Potential hardcoded secret",
        description="Secret A",
        severity=Severity.LOW,
        confidence=Confidence.LOW,
        category="secrets",
        verification_status="needs_manual_review",
        source="mobsf",
        evidence="api_key_one",
    )
    secret_b = NormalisedFinding(
        title="Potential hardcoded secret",
        description="Secret B",
        severity=Severity.LOW,
        confidence=Confidence.LOW,
        category="secrets",
        verification_status="needs_manual_review",
        source="mobsf",
        evidence="api_key_two",
    )

    merged = deduplicate_findings([mobsf_debug, ag_debug, secret_a, secret_b])
    assert len(merged) == 3

    debug_finding = merged[0]
    assert debug_finding.severity == Severity.HIGH  # never inflated to Critical
    assert debug_finding.contributing_engines == ("mobsf", "androguard")
    assert "[mobsf]" in (debug_finding.evidence or "")
    assert "[androguard]" in (debug_finding.evidence or "")


def test_scoring_excludes_permissions_and_reports_completeness() -> None:
    findings = [
        Finding(
            scan_id="s",
            title="High 1",
            description="",
            severity="High",
            confidence="High",
            category="manifest",
            verification_status="automated",
            source="androguard",
            fingerprint="fp-1",
        ),
        Finding(
            scan_id="s",
            title="Permission sensitive",
            description="",
            severity="Critical",
            confidence="High",
            category="permission",
            verification_status="automated",
            source="mobsf",
            fingerprint="fp-perm",
        ),
        Finding(
            scan_id="s",
            title="Info pattern",
            description="",
            severity="Info",
            confidence="High",
            category="behaviour",
            verification_status="needs_manual_review",
            source="quark",
            fingerprint="fp-info",
        ),
    ]
    partial_engines = [
        ScanEngineExecution(
            scan_id="s", engine_name="mobsf", status=EngineStatus.UNAVAILABLE.value
        ),
        ScanEngineExecution(
            scan_id="s", engine_name="androguard", status=EngineStatus.COMPLETED.value
        ),
        ScanEngineExecution(scan_id="s", engine_name="quark", status=EngineStatus.COMPLETED.value),
    ]

    result = assess_risk(findings, partial_engines)
    assert result.score == 4  # round(100 * (1 - exp(-7 / 160))), 0=safest, 100=highest risk
    assert result.grade == "A"
    assert result.scan_completeness == "partial"
    assert result.completed_engines == 2
    assert result.total_engines == 3


def test_three_engine_orchestration_and_api_endpoints(
    client: TestClient,
    session_factory: sessionmaker[Session],
    tmp_path: Path,
) -> None:
    class StubMobsf:
        engine_name = "mobsf"
        engine_version = "4.7.1"

        def is_available(self) -> bool:
            return True

        def scan_apk(self, apk_path: Path) -> ScannerResult:
            return ScannerResult(
                engine="mobsf",
                engine_version="4.7.1",
                status=EngineStatus.COMPLETED,
                raw_report=json.dumps(
                    {"app_name": "Fixture App", "package_name": "com.appcheck.fixture"}
                ),
                findings=[
                    NormalisedFinding(
                        title='Application is debuggable (android:debuggable="true")',
                        description="Debug mode on",
                        severity=Severity.HIGH,
                        confidence=Confidence.HIGH,
                        category="manifest",
                        verification_status="automated",
                        masvs_category="MASVS-RESILIENCE-2",
                        source="mobsf",
                        affected_component="application",
                        evidence="mobsf manifest debuggable=true",
                    )
                ],
                metadata={
                    "application_name": "Fixture App",
                    "package_name": "com.appcheck.fixture",
                },
            )

    class StubFailingQuark:
        engine_name = "quark"
        engine_version = "26.12.1"

        def is_available(self) -> bool:
            return False

        def scan_apk(self, apk_path: Path) -> ScannerResult:
            return ScannerResult(
                engine="quark",
                engine_version="26.12.1",
                status=EngineStatus.UNAVAILABLE,
                errors=["Rules missing"],
            )

    with session_factory() as session:
        scan = scan_service.create_scan(
            session, sha256="e" * 64, filename="fixture.apk", size_bytes=FIXTURE_APK.stat().st_size
        )
        run_three_engine_scan(
            session,
            scan,
            FIXTURE_APK,
            [StubMobsf(), AndroguardScannerAdapter(), StubFailingQuark()],
            reports_dir=tmp_path / "reports",
        )
        scan_id = scan.id
        assert scan.status == ScanStatus.PARTIAL.value
        assert scan.scan_completeness == "partial"

    engines_res = client.get(f"/api/v1/scans/{scan_id}/engines")
    assert engines_res.status_code == 200
    engines_body = engines_res.json()
    assert engines_body["scan_status"] == "Partial"
    assert engines_body["scan_completeness"] == "partial"
    assert {e["engine_name"]: e["status"] for e in engines_body["engines"]} == {
        "mobsf": "COMPLETED",
        "androguard": "COMPLETED",
        "quark": "UNAVAILABLE",
    }

    summary_res = client.get(f"/api/v1/scans/{scan_id}/summary")
    assert summary_res.status_code == 200
    assert summary_res.json()["score"] is not None
    assert summary_res.json()["completed_engines"] == 2
    assert summary_res.json()["total_engines"] == 3

    perms_res = client.get(f"/api/v1/scans/{scan_id}/permissions")
    assert perms_res.status_code == 200
    perm_names = {p["permission_name"] for p in perms_res.json()["items"]}
    assert "android.permission.CAMERA" in perm_names

    graph_res = client.get(f"/api/v1/scans/{scan_id}/graph")
    assert graph_res.status_code == 200
    graph_body = graph_res.json()
    assert len(graph_body["nodes"]) >= 5
    assert graph_body["has_relationships"] is True
    assert any(edge["relationship_type"] == "shared_code_location" for edge in graph_body["edges"])


def test_quark_level3_only_maps_to_info_and_decay_avoids_hard_zero_clamp() -> None:
    from app.scanners.quark.normaliser import normalise_quark_report

    sample = json.dumps(
        {
            "crimes": [
                {
                    "rule": "r_lvl3",
                    "crime": "Two APIs exist somewhere",
                    "confidence": "60%",
                    "score": 4,
                    "label": ["network"],
                },
                {
                    "rule": "r_lvl4",
                    "crime": "Verified same-method sequence",
                    "confidence": "80%",
                    "score": 4,
                    "label": ["network"],
                },
            ]
        }
    )
    items = {f.source_rule_id: f for f in normalise_quark_report(sample)}
    assert items["r_lvl3"].severity == Severity.INFO
    assert items["r_lvl4"].severity == Severity.HIGH

    many_mediums = [
        Finding(
            scan_id="s",
            title=f"Med {i}",
            description="",
            severity="Medium",
            confidence="High",
            category="code",
            verification_status="automated",
            source="mobsf",
            fingerprint=f"fp-m-{i}",
        )
        for i in range(30)
    ]
    decayed = assess_risk(many_mediums)
    assert 45 <= (decayed.score or 0) <= 60  # smooth 0=safe..100=risk curve instead of hard 100
    assert assess_risk([]).score == 0
    assert assess_risk([]).grade == "A"


def test_correlate_findings_handles_no_relationships_state() -> None:
    independent = [
        Finding(
            id=1,
            scan_id="s",
            title="A",
            description="",
            severity="High",
            confidence="High",
            category="manifest",
            verification_status="automated",
            source="androguard",
            affected_component="com.example.CompA",
            masvs_category="MASVS-PLATFORM-1",
        ),
        Finding(
            id=2,
            scan_id="s",
            title="B",
            description="",
            severity="Medium",
            confidence="Medium",
            category="code",
            verification_status="automated",
            source="androguard",
            affected_class="Lcom/example/OtherClass;",
            masvs_category="MASVS-CRYPTO-1",
        ),
    ]
    assert correlate_findings(independent) == []
