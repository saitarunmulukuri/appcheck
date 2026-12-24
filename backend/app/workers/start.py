import os
from typing import Any

from redis import Redis
from rq import Queue, Worker
from rq.job import Job
from rq.registry import StartedJobRegistry

from app.core.config import get_settings
from app.database.session import SessionLocal
from app.workers.queue import QUEUE_NAME
from app.workers.reconcile import STUCK_ERROR, mark_scan_failed_if_active, reconcile_stuck_scans


class AppCheckWorker(Worker):
    """RQ worker that immediately fails scans when a work-horse is killed (e.g. OOM)."""

    def handle_work_horse_killed(self, job: Job, retpid: int, ret_val: int, rusage: Any) -> None:
        wifsignaled = getattr(os, "WIFSIGNALED", None)
        wtermsig = getattr(os, "WTERMSIG", None)
        sig = (
            wtermsig(ret_val)
            if ret_val and callable(wifsignaled) and callable(wtermsig) and wifsignaled(ret_val)
            else None
        )
        reason = (
            f"{STUCK_ERROR} (signal {sig} — likely out of memory on a very large APK)"
            if sig == 9
            else f"{STUCK_ERROR} (signal {sig})"
            if sig is not None
            else STUCK_ERROR
        )
        mark_scan_failed_if_active(SessionLocal, job.id, reason)
        super().handle_work_horse_killed(job, retpid, ret_val, rusage)  # type: ignore[no-untyped-call]


def main() -> None:
    """Reconcile abandoned scans, then start the RQ worker."""
    settings = get_settings()
    connection = Redis.from_url(settings.redis_url)
    queue = Queue(QUEUE_NAME, connection=connection)
    live_ids = set(queue.get_job_ids()) | set(StartedJobRegistry(queue=queue).get_job_ids())

    reconciled = reconcile_stuck_scans(SessionLocal, live_ids)
    print(f"Reconciled {len(reconciled)} stuck scan(s) as Failed", flush=True)

    AppCheckWorker([QUEUE_NAME], connection=connection).work()


if __name__ == "__main__":
    main()
