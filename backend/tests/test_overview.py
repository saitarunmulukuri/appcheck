from datetime import UTC, datetime, timedelta
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.models.finding import Finding
from app.models.scan import Scan


def add_scan(
    session: Session,
    *,
    status: str,
    name: str | None,
    package: str | None,
    created: datetime,
    filename: str = "app.apk",
    findings: list[tuple[str, str]] | None = None,
) -> str:
    scan = Scan(
        id=str(uuid4()),
        sha256=uuid4().hex * 2,
        filename=filename,
        size_bytes=100,
        status=status,
        application_name=name,
        package_name=package,
        version_name="1.0",
        version_code=1,
        created_at=created,
        updated_at=created,
    )
    session.add(scan)
    session.flush()
    for title, severity in findings or []:
        session.add(
            Finding(
                scan_id=scan.id,
                title=title,
                description="",
                severity=severity,
                confidence="High",
                category="manifest",
                verification_status="automated",
                source="mobsf",
            )
        )
    return scan.id


def test_overview_is_empty_on_fresh_database(client: TestClient) -> None:
    response = client.get("/api/v1/overview")

    assert response.status_code == 200
    body = response.json()
    assert body["scans_total"] == 0
    assert body["apps_total"] == 0
    assert body["recent_scans"] == []
    assert body["apps"] == []
    assert body["severity_counts"] == {
        "Critical": 0,
        "High": 0,
        "Medium": 0,
        "Low": 0,
        "Info": 0,
    }
    assert body["evidence"] == {"imports": 0, "transactions": 0, "indicators": 0}


def test_overview_uses_latest_completed_scan_per_app(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    base = datetime(2026, 12, 20, 9, 0, tzinfo=UTC)
    with session_factory() as session:
        add_scan(
            session,
            status="Completed",
            name="Demo Bank",
            package="com.demo",
            created=base,
            findings=[("Debuggable", "High"), ("Backup", "Medium")],
        )
        # A newer failed retry must not hide the earlier completed results.
        add_scan(
            session,
            status="Failed",
            name="Demo Bank",
            package="com.demo",
            created=base + timedelta(hours=1),
            filename="demo-retry.apk",
        )
        add_scan(
            session,
            status="Completed",
            name="Demo Shop",
            package="com.shop",
            created=base + timedelta(hours=2),
            findings=[("Secret", "Critical"), ("Tracker", "Info")],
        )
        session.commit()

    response = client.get("/api/v1/overview")

    assert response.status_code == 200
    body = response.json()
    assert body["scans_total"] == 3
    assert body["scans_completed"] == 2
    assert body["scans_failed"] == 1
    assert body["scans_active"] == 0
    assert body["apps_total"] == 2
    assert body["severity_counts"] == {
        "Critical": 1,
        "High": 1,
        "Medium": 1,
        "Low": 0,
        "Info": 1,
    }
    assert [scan["filename"] for scan in body["recent_scans"]] == [
        "app.apk",
        "demo-retry.apk",
        "app.apk",
    ]

    apps = {item["package_name"]: item for item in body["apps"]}
    bank = apps["com.demo"]
    assert bank["scan_count"] == 2
    assert bank["latest_scan"]["status"] == "Failed"
    assert bank["latest_completed_scan"]["status"] == "Completed"
    assert bank["risk_level"] == "Medium"
    assert bank["severity_counts"]["High"] == 1
    assert bank["severity_counts"]["Medium"] == 1
    shop = apps["com.shop"]
    assert shop["risk_level"] == "High"
    assert shop["severity_counts"]["Critical"] == 1


def test_overview_limits_recent_scans_to_five(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    base = datetime(2026, 12, 20, 9, 0, tzinfo=UTC)
    with session_factory() as session:
        for index in range(7):
            add_scan(
                session,
                status="Completed",
                name=f"App {index}",
                package=f"com.app{index}",
                created=base + timedelta(minutes=index),
            )
        session.commit()

    body = client.get("/api/v1/overview").json()

    assert len(body["recent_scans"]) == 5
    assert [scan["application_name"] for scan in body["recent_scans"]] == [
        "App 6",
        "App 5",
        "App 4",
        "App 3",
        "App 2",
    ]


def test_scan_responses_include_severity_counts(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    base = datetime(2026, 12, 20, 9, 0, tzinfo=UTC)
    with session_factory() as session:
        scan_id = add_scan(
            session,
            status="Completed",
            name="Demo Bank",
            package="com.demo",
            created=base,
            findings=[("Debuggable", "High"), ("Backup", "Medium"), ("Other", "Medium")],
        )
        session.commit()

    listed = client.get("/api/v1/scans").json()["items"][0]
    single = client.get(f"/api/v1/scans/{scan_id}").json()

    for body in (listed, single):
        assert body["severity_counts"] == {
            "Critical": 0,
            "High": 1,
            "Medium": 2,
            "Low": 0,
            "Info": 0,
        }
