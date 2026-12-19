from pydantic import BaseModel


class PaymentRuleResultResponse(BaseModel):
    id: str
    title: str
    masvs: str
    support: str
    status: str
    finding_ids: list[int]


class PaymentAssessmentResponse(BaseModel):
    scan_id: str
    label: str
    rules: list[PaymentRuleResultResponse]
    masvs_coverage: dict[str, int]
