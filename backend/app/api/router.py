from fastapi import APIRouter, Depends

from app.api.routes import assistant, config, overview, scans
from app.core.security import require_api_key

api_router = APIRouter(dependencies=[Depends(require_api_key)])
api_router.include_router(config.router, prefix="/config")
api_router.include_router(overview.router)
api_router.include_router(scans.router, prefix="/scans")
api_router.include_router(assistant.router)
