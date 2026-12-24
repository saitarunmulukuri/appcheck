from datetime import UTC, datetime

from sqlalchemy.orm import Session, sessionmaker

from app.models.scan import Scan
from app.models.scan_engine import ScanEngineExecution
from app.workers.reconcile import (
    STUCK_ERROR,
    mark_scan_failed_if_active,
    reconcile_stuck_scans,
)


def add_scan(session: Session, scan_id: str, status: str) -> None:
    now = datetime.now(UTC)
    session.add(
        Scan(
            id=scan_id,
            sha256=scan_id.ljust(64, "0")[:64],
            filename="x.apk",
            size_bytes=1,
            status=status,
            created_at=now,
            updated_at=now,
        )
    )


def test_reconcile_marks_only_jobless_active_scans(
    session_factory: sessionmaker[Session],
) -> None:
    with session_factory() as session:
        add_scan(session, "queued-live", "Queued")
        add_scan(session, "scanning-live", "Scanning")
        add_scan(session, "scanning-stuck", "Scanning")
        add_scan(session, "processing-stuck", "Processing findings")
        add_scan(session, "completed", "Completed")
        session.commit()

    reconciled = reconcile_stuck_scans(session_factory, {"queued-live", "scanning-live"})

    assert sorted(reconciled) == ["processing-stuck", "scanning-stuck"]
    with session_factory() as session:
        stuck = session.get(Scan, "scanning-stuck")
        assert stuck is not None
        assert stuck.status == "Failed"
        assert stuck.error == STUCK_ERROR
        assert session.get(Scan, "queued-live").status == "Queued"
        assert session.get(Scan, "completed").status == "Completed"


def test_reconcile_with_no_stuck_scans_returns_empty(
    session_factory: sessionmaker[Session],
) -> None:
    with session_factory() as session:
        add_scan(session, "scanning-live", "Scanning")
        session.commit()

    assert reconcile_stuck_scans(session_factory, {"scanning-live"}) == []


def test_mark_scan_failed_also_fails_running_engines(
    session_factory: sessionmaker[Session],
) -> None:
    with session_factory() as session:
        add_scan(session, "oom-scan", "Scanning")
        session.add(
            ScanEngineExecution(
                scan_id="oom-scan",
                engine_name="mobsf",
                status="RUNNING",
                started_at=datetime.now(UTC),
                finding_count=0,
            )
        )
        session.add(
            ScanEngineExecution(
                scan_id="oom-scan",
                engine_name="androguard",
                status="COMPLETED",
                started_at=datetime.now(UTC),
                completed_at=datetime.now(UTC),
                finding_count=2,
            )
        )
        session.commit()

    changed = mark_scan_failed_if_active(session_factory, "oom-scan", "killed (signal 9)")
    assert changed is True

    with session_factory() as session:
        scan = session.get(Scan, "oom-scan")
        assert scan is not None and scan.status == "Failed"
        assert scan.error == "killed (signal 9)"
        rows = {
            e.engine_name: e
            for e in session.query(ScanEngineExecution).filter_by(scan_id="oom-scan").all()
        }
        assert rows["mobsf"].status == "FAILED"
        assert rows["mobsf"].error_message == "killed (signal 9)"
        assert rows["androguard"].status == "COMPLETED"
