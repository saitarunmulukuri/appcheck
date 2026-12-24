from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.models.finding import Finding
from app.rules.assessment import assess_security_rules, masvs_coverage
from app.services import scan_service
from app.services.findings_service import replace_findings

FIXTURE = Path(__file__).parent / "fixtures" / "mobsf_ovaa_excerpt.json"


def make_finding(
    *,
    finding_id: int,
    title: str,
    category: str,
    severity: str = "Medium",
    masvs: str | None = None,
) -> Finding:
    return Finding(
        id=finding_id,
        scan_id="scan",
        title=title,
        description="",
        severity=severity,
        confidence="High",
        category=category,
        masvs_category=masvs,
        verification_status="automated",
        source="mobsf",
    )


def test_rules_trigger_on_matching_findings() -> None:
    findings = [
        make_finding(finding_id=1, title="Clear text traffic is Enabled", category="manifest"),
        make_finding(
            finding_id=2,
            title="Debug Enabled For App [android:debuggable=true]",
            category="manifest",
        ),
        make_finding(
            finding_id=3,
            title="Dangerous permission: android.permission.SEND_SMS",
            category="permission",
        ),
        make_finding(finding_id=4, title="android webview allow file from url", category="code"),
    ]

    results = {result.rule.id: result for result in assess_security_rules(findings)}

    assert results["cleartext_traffic"].status == "triggered"
    assert results["cleartext_traffic"].finding_ids == [1]
    assert results["debuggable_build"].finding_ids == [2]
    assert results["sms_permissions"].finding_ids == [3]
    assert results["webview_issues"].finding_ids == [4]
    assert results["trackers"].status == "not_observed"


def test_manual_review_rules_never_trigger() -> None:
    findings = [
        make_finding(finding_id=1, title="android ssl pinning", category="code"),
    ]

    results = {result.rule.id: result for result in assess_security_rules(findings)}

    assert results["certificate_pinning"].status == "manual_review"
    assert results["certificate_pinning"].finding_ids == []


def test_masvs_coverage_counts_only_reported_categories() -> None:
    findings = [
        make_finding(finding_id=1, title="a", category="code", masvs="MSTG-PLATFORM-7"),
        make_finding(finding_id=2, title="b", category="code", masvs="MSTG-PLATFORM-7"),
        make_finding(finding_id=3, title="c", category="manifest"),
    ]

    assert masvs_coverage(findings) == {"MSTG-PLATFORM-7": 2}


def test_assessment_endpoint_on_real_excerpt(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    with session_factory() as session:
        scan = scan_service.create_scan(
            session, sha256="a" * 64, filename="excerpt.apk", size_bytes=1
        )
    with session_factory() as session:
        replace_findings(session, scan.id, FIXTURE.read_text(encoding="utf-8"))

    response = client.get(f"/api/v1/scans/{scan.id}/assessment")

    assert response.status_code == 200
    body = response.json()
    assert body["label"] == "indicative assessment"
    rules = {rule["id"]: rule for rule in body["rules"]}
    assert rules["webview_issues"]["status"] == "triggered"
    assert rules["tamper_resistance"]["status"] == "triggered"
    assert rules["certificate_pinning"]["status"] == "manual_review"
    assert body["masvs_coverage"] == {"MSTG-NETWORK-4": 1, "MSTG-PLATFORM-7": 1}


def test_assessment_unknown_scan_returns_404(client: TestClient) -> None:
    assert client.get("/api/v1/scans/nope/assessment").status_code == 404
