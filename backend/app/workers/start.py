from redis import Redis
from rq import Queue, Worker
from rq.registry import StartedJobRegistry

from app.core.config import get_settings
from app.database.session import SessionLocal
from app.workers.queue import QUEUE_NAME
from app.workers.reconcile import reconcile_stuck_scans


def main() -> None:
    """Reconcile abandoned scans, then start the RQ worker."""
    settings = get_settings()
    connection = Redis.from_url(settings.redis_url)
    queue = Queue(QUEUE_NAME, connection=connection)
    live_ids = set(queue.get_job_ids()) | set(StartedJobRegistry(queue=queue).get_job_ids())

    reconciled = reconcile_stuck_scans(SessionLocal, live_ids)
    print(f"Reconciled {len(reconciled)} stuck scan(s) as Failed", flush=True)

    Worker([QUEUE_NAME], connection=connection).work()


if __name__ == "__main__":
    main()
