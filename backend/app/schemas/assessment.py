from pydantic import BaseModel


class SecurityRuleResultResponse(BaseModel):
    id: str
    title: str
    masvs: str
    support: str
    status: str
    finding_ids: list[int]


class SecurityAssessmentResponse(BaseModel):
    scan_id: str
    label: str
    rules: list[SecurityRuleResultResponse]
    masvs_coverage: dict[str, int]
