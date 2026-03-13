from __future__ import annotations

from pydantic import BaseModel


class TrainRunRequest(BaseModel):
    use_existing_parameters: bool = False


class TrainStatusResponse(BaseModel):
    status: str
    current_phase: str
    progress: float
    message: str | None = None
