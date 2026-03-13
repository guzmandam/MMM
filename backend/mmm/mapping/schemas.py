from __future__ import annotations

from pydantic import BaseModel, Field


class ColumnMapping(BaseModel):
    column_name: str
    role: str
    channel_name: str | None = None
    sign_constraint: str = "none"
    data_type: str | None = None


class MappingConfigureRequest(BaseModel):
    mappings: list[ColumnMapping]


class MappingValidationResponse(BaseModel):
    valid: bool
    issues: list[str]
    summary: dict[str, str | int]
