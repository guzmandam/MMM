from __future__ import annotations

from pydantic import BaseModel, Field


class ProjectCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=500)


class ProjectResponse(BaseModel):
    project_id: str
    name: str
    description: str
    target_column: str | None = None
    date_column: str | None = None
    geo_column: str | None = None
    granularity: str | None = None
