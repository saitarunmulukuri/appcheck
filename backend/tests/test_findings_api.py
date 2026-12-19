from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.models.finding import Finding
from app.services import scan_service
from app.services.findings_service import replace_findings

FIXTURE = Path(__file__).parent / "fixtures" / "mobsf_ovaa_excerpt.json"


def make_scan(session_factory: sessionmaker[Session]) -> str:
    with session_factory() as session:
        scan = scan_service.create_scan(
            session,
            sha256="c" * 64,
            filename="excerpt.apk",
            size_bytes=10,
        )
    return scan.id


def seed_findings(session_factory: sessionmaker[Session], scan_id: str) -> None:
    with session_factory() as session:
        replace_findings(session, scan_id, FIXTURE.read_text(encoding="utf-8"))


def test_findings_list_with_severity_counts(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    scan_id = make_scan(session_factory)
    seed_findings(session_factory, scan_id)

    response = client.get(f"/api/v1/scans/{scan_id}/findings")

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 9
    assert body["severity_counts"] == {
        "Critical": 0,
        "High": 2,
        "Medium": 4,
        "Low": 3,
        "Info": 0,
    }
    assert body["items"][0]["severity"] == "High"


def test_findings_filter_by_severity(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    scan_id = make_scan(session_factory)
    seed_findings(session_factory, scan_id)

    body = client.get(f"/api/v1/scans/{scan_id}/findings", params={"severity": "High"}).json()

    assert body["total"] == 2
    assert all(item["severity"] == "High" for item in body["items"])


def test_findings_pagination_edges(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    scan_id = make_scan(session_factory)
    seed_findings(session_factory, scan_id)

    first = client.get(
        f"/api/v1/scans/{scan_id}/findings", params={"page": 1, "page_size": 4}
    ).json()
    last = client.get(
        f"/api/v1/scans/{scan_id}/findings", params={"page": 3, "page_size": 4}
    ).json()
    beyond = client.get(
        f"/api/v1/scans/{scan_id}/findings", params={"page": 4, "page_size": 4}
    ).json()

    assert len(first["items"]) == 4
    assert len(last["items"]) == 1
    assert beyond["items"] == []
    assert beyond["total"] == 9


def test_findings_reject_invalid_filters(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    scan_id = make_scan(session_factory)

    bad_severity = client.get(f"/api/v1/scans/{scan_id}/findings", params={"severity": "Bad"})
    bad_page_size = client.get(f"/api/v1/scans/{scan_id}/findings", params={"page_size": 0})

    assert bad_severity.status_code == 422
    assert bad_page_size.status_code == 422


def test_findings_unknown_scan_returns_404(client: TestClient) -> None:
    assert client.get("/api/v1/scans/nope/findings").status_code == 404


def test_replace_findings_is_idempotent(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    scan_id = make_scan(session_factory)
    seed_findings(session_factory, scan_id)
    seed_findings(session_factory, scan_id)

    with session_factory() as session:
        count = session.scalar(
            select(func.count()).select_from(Finding).where(Finding.scan_id == scan_id)
        )
    assert count == 9


def test_report_endpoint_returns_stored_json(
    client: TestClient, session_factory: sessionmaker[Session], settings: Settings
) -> None:
    scan_id = make_scan(session_factory)
    reports = Path(settings.reports_dir)
    reports.mkdir(parents=True, exist_ok=True)
    (reports / f"{scan_id}.json").write_text('{"app_name": "demo"}', encoding="utf-8")

    response = client.get(f"/api/v1/scans/{scan_id}/report")

    assert response.status_code == 200
    assert response.json() == {"app_name": "demo"}


def test_report_missing_returns_404(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    scan_id = make_scan(session_factory)

    response = client.get(f"/api/v1/scans/{scan_id}/report")

    assert response.status_code == 404
