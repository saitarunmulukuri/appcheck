from fastapi import APIRouter, Depends

from app.api.routes import config, evidence, overview, rules, scans, transactions
from app.core.security import require_api_key

api_router = APIRouter(dependencies=[Depends(require_api_key)])
api_router.include_router(config.router, prefix="/config")
api_router.include_router(overview.router)
api_router.include_router(scans.router, prefix="/scans")
api_router.include_router(evidence.router, prefix="/evidence")
api_router.include_router(rules.router, prefix="/rules")
api_router.include_router(transactions.router, prefix="/transactions")
