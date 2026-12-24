from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.models.finding import Finding
from app.services import scan_service
from app.services.findings_service import replace_findings
from app.services.risk_service import assess_risk

FIXTURE = Path(__file__).parent / "fixtures" / "mobsf_ovaa_excerpt.json"


def make_finding(severity: str, key: str = "x") -> Finding:
    return Finding(
        scan_id="scan",
        title=f"{severity} finding {key}",
        description="",
        severity=severity,
        confidence="High",
        category="manifest",
        verification_status="automated",
        source="mobsf",
    )


def test_permission_does_not_raise_risk() -> None:
    permission = make_finding("Critical")
    permission.category = "permission"
    assert assess_risk([permission]) == assess_risk([])


def test_risk_rule_branches() -> None:
    assert assess_risk([]).risk_level == "Low"
    assert assess_risk([make_finding("Medium")] * 4).risk_level == "Low"
    assert assess_risk([make_finding("High")]).risk_level == "Medium"
    assert assess_risk([make_finding("Medium")] * 5).risk_level == "Medium"
    assert assess_risk([make_finding("High")] * 3).risk_level == "High"
    assert assess_risk([make_finding("Critical")]).risk_level == "High"


def test_triggers_match_the_level() -> None:
    findings = [
        make_finding("High", "a"),
        make_finding("Medium", "b"),
        make_finding("Low", "c"),
    ]

    assessment = assess_risk(findings)

    assert assessment.risk_level == "Medium"
    assert {f.severity for f in assessment.triggering_findings} == {"High", "Medium"}


def test_summary_endpoint_on_real_excerpt(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    with session_factory() as session:
        scan = scan_service.create_scan(
            session, sha256="a" * 64, filename="excerpt.apk", size_bytes=1
        )
    with session_factory() as session:
        replace_findings(session, scan.id, FIXTURE.read_text(encoding="utf-8"))

    response = client.get(f"/api/v1/scans/{scan.id}/summary")

    assert response.status_code == 200
    body = response.json()
    assert body["label"] == "indicative risk level"
    assert body["risk_level"] == "Medium"  # 2 High (< 3) but any High -> Medium
    assert body["severity_counts"] == {
        "Critical": 0,
        "High": 2,
        "Medium": 4,
        "Low": 3,
        "Info": 0,
    }
    assert len(body["triggering_findings"]) == 6  # 2 High + 4 Medium
    assert {item["severity"] for item in body["triggering_findings"]} == {"High", "Medium"}


def test_summary_unknown_scan_returns_404(client: TestClient) -> None:
    assert client.get("/api/v1/scans/nope/summary").status_code == 404


def test_null_version_is_reported_as_unknown(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    with session_factory() as session:
        scan = scan_service.create_scan(
            session, sha256="b" * 64, filename="noversion.apk", size_bytes=1
        )

    body = client.get(f"/api/v1/scans/{scan.id}").json()

    assert body["version_name"] == "unknown"
    assert body["version_code"] is None
