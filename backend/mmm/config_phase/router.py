from __future__ import annotations

from fastapi import APIRouter, Depends

from backend.dependencies import get_current_user, get_workspace_connection
from backend.mmm.config_phase.schemas import HyperparameterConfigRequest, ModelSelectionRequest
from backend.mmm.config_phase.service import get_hyperparams_config, merge_project_model_config, save_hyperparams_config
from backend.responses import ok


router = APIRouter(prefix="/{project_id}/config", tags=["config"])


@router.post("/hyperparams")
def save_config(project_id: str, payload: HyperparameterConfigRequest, _user=Depends(get_current_user), conn=Depends(get_workspace_connection)):
    existing = get_hyperparams_config(conn, project_id) or {}
    merged = {**existing, **payload.model_dump()}
    save_hyperparams_config(conn, project_id, merged)
    return ok(merged)


@router.get("/hyperparams")
def get_config(project_id: str, _user=Depends(get_current_user), conn=Depends(get_workspace_connection)):
    return ok(get_hyperparams_config(conn, project_id))


@router.post("/selection")
def save_model_selection(
    project_id: str,
    payload: ModelSelectionRequest,
    _user=Depends(get_current_user),
    conn=Depends(get_workspace_connection),
):
    updated = merge_project_model_config(conn, project_id, {"selected_response_family": payload.selected_response_family})
    return ok({"selected_response_family": updated.get("selected_response_family")})
