from __future__ import annotations

from fastapi import APIRouter, Depends

from backend.dependencies import get_current_user, get_workspace_connection
from backend.mmm.config_phase.schemas import HyperparameterConfigRequest
from backend.mmm.config_phase.service import get_hyperparams_config, save_hyperparams_config
from backend.responses import ok


router = APIRouter(prefix="/{project_id}/config", tags=["config"])


@router.post("/hyperparams")
def save_config(project_id: str, payload: HyperparameterConfigRequest, _user=Depends(get_current_user), conn=Depends(get_workspace_connection)):
    save_hyperparams_config(conn, project_id, payload.model_dump())
    return ok(payload.model_dump())


@router.get("/hyperparams")
def get_config(project_id: str, _user=Depends(get_current_user), conn=Depends(get_workspace_connection)):
    return ok(get_hyperparams_config(conn, project_id))
