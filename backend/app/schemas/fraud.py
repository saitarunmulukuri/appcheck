from datetime import datetime

from pydantic import BaseModel

from app.schemas.evidence import TransactionResponse


class RuleSettingResponse(BaseModel):
    rule_id: str
    title: str
    description: str
    recommendation: str
    enabled: bool
    updated_at: datetime


class RuleSettingUpdate(BaseModel):
    enabled: bool


class FraudFlagResponse(BaseModel):
    id: int
    rule_id: str
    rule_title: str
    recommendation: str
    confidence: str
    evidence: str | None
    status: str
    transaction: TransactionResponse
