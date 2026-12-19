from datetime import UTC, datetime

from sqlalchemy.orm import Session, sessionmaker

from app.models.scan import Scan
from app.workers.reconcile import STUCK_ERROR, reconcile_stuck_scans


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
