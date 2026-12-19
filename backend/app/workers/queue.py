from redis import Redis
from rq import Queue

from app.core.config import get_settings

QUEUE_NAME = "payshield"


def get_queue() -> Queue:
    """FastAPI dependency returning the RQ queue used for scans."""
    connection = Redis.from_url(get_settings().redis_url)
    return Queue(QUEUE_NAME, connection=connection)
