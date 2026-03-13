from __future__ import annotations

from pydantic import BaseModel


class UploadResponse(BaseModel):
    project_id: str
    rows: int
    columns: list[str]


class PreviewResponse(BaseModel):
    columns: list[dict]
    rows: list[dict]


class QualityResponse(BaseModel):
    row_count: int
    column_count: int
    granularity: str
    missing_by_column: dict[str, int]
    zero_rates: dict[str, float]
    date_range: dict[str, str | None]
