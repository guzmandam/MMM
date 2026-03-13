from __future__ import annotations

from pydantic import BaseModel


class SuperReportResponse(BaseModel):
    project: dict
    narrative: dict
    parameters: dict
    validations: dict
    contributions: dict
    dynamic_betas: dict
    saturation_curves: list[dict]
    roi: dict
    metadata: dict
