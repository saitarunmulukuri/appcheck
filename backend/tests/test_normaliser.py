from pathlib import Path

import pytest

from app.scanners.base import ScannerAdapter
from app.scanners.mobsf.adapter import MobsfScannerAdapter
from app.scanners.normaliser import normalise_report

FIXTURE = Path(__file__).parent / "fixtures" / "mobsf_ovaa_excerpt.json"


def load_report() -> str:
    return FIXTURE.read_text(encoding="utf-8")


def test_counts_match_the_real_excerpt() -> None:
    findings = normalise_report(load_report())

    counts: dict[str, int] = {}
    for finding in findings:
        counts[finding.severity.value] = counts.get(finding.severity.value, 0) + 1

    assert counts == {"High": 2, "Medium": 4, "Low": 3}
    assert len(findings) == 9


def test_rule_backed_titles_come_from_the_report() -> None:
    titles = {finding.title for finding in normalise_report(load_report())}

    assert "android webview allow file from url" in titles
    assert "android ssl pinning" in titles
    assert "Dangerous permission: android.permission.READ_EXTERNAL_STORAGE" in titles


def test_normal_permission_is_information_only() -> None:
    findings = normalise_report(load_report())

    assert findings
    assert not any("INTERNET" in (finding.evidence or "") for finding in findings)


def test_certificate_info_entry_is_not_a_finding() -> None:
    titles = {finding.title for finding in normalise_report(load_report())}

    assert "Signed Application" not in titles


def test_code_findings_keep_masvs_from_mobsf() -> None:
    findings = normalise_report(load_report())
    webview = next(f for f in findings if f.title == "android webview allow file from url")

    assert webview.masvs_category == "MSTG-PLATFORM-7"
    assert webview.file_path == "oversecured/ovaa/activities/WebViewActivity.java"


def test_secrets_are_low_confidence() -> None:
    secrets = [f for f in normalise_report(load_report()) if f.category == "secrets"]

    assert len(secrets) == 2
    assert all(f.confidence.value == "Low" for f in secrets)
    assert all(f.verification_status == "needs_manual_review" for f in secrets)


def test_invalid_json_yields_no_findings() -> None:
    assert normalise_report("not json") == []
    assert normalise_report('["a list"]') == []


def test_unknown_engine_raises() -> None:
    with pytest.raises(ValueError, match="Unsupported scanner engine"):
        normalise_report("{}", engine="unknown")


def test_mobsf_adapter_satisfies_scanner_protocol() -> None:
    adapter = MobsfScannerAdapter("http://mobsf:8000", "test-key")
    assert isinstance(adapter, ScannerAdapter)
    assert adapter.engine_name == "mobsf"
