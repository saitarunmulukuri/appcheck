from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.evidence import EvidenceImport
from app.models.fraud import RuleSetting
from app.schemas.fraud import RuleSettingResponse, RuleSettingUpdate
from app.services.fraud_rules import evaluate_rules

router = APIRouter(tags=["rules"])


def _to_response(setting: RuleSetting) -> RuleSettingResponse:
    return RuleSettingResponse(
        rule_id=setting.rule_id,
        title=setting.title,
        description=setting.description,
        recommendation=setting.recommendation,
        enabled=setting.enabled,
        updated_at=setting.updated_at,
    )


@router.get("", response_model=list[RuleSettingResponse], summary="List fraud rules")
def list_rules(db: Annotated[Session, Depends(get_db)]) -> list[RuleSettingResponse]:
    """Return every rule with its stored recommendation and toggle state."""
    settings: Sequence[RuleSetting] = db.scalars(
        select(RuleSetting).order_by(RuleSetting.rule_id)
    ).all()
    return [_to_response(setting) for setting in settings]


@router.patch(
    "/{rule_id}",
    response_model=RuleSettingResponse,
    summary="Enable or disable a fraud rule",
)
def update_rule(
    rule_id: str,
    update: RuleSettingUpdate,
    db: Annotated[Session, Depends(get_db)],
) -> RuleSettingResponse:
    """Toggle one rule and rebuild the indicators for completed imports."""
    setting = db.get(RuleSetting, rule_id)
    if setting is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Rule not found",
        )
    setting.enabled = update.enabled
    setting.updated_at = datetime.now(UTC)
    db.commit()
    db.refresh(setting)

    completed_ids = db.scalars(
        select(EvidenceImport.id).where(EvidenceImport.status == "Completed")
    ).all()
    for evidence_id in completed_ids:
        evaluate_rules(db, evidence_id)

    db.refresh(setting)
    return _to_response(setting)
