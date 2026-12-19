from fastapi import APIRouter

from app.api.routes import config, scans

api_router = APIRouter()
api_router.include_router(config.router, prefix="/config")
api_router.include_router(scans.router, prefix="/scans")
