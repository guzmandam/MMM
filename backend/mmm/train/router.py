from __future__ import annotations

import json

from fastapi import APIRouter, BackgroundTasks, Depends, File, UploadFile

from backend.config import get_settings
from backend.dependencies import get_current_user, get_workspace_connection
from backend.mmm.mapping.service import get_mapping
from backend.mmm.report.export import import_parameters, import_transformed
from backend.mmm.train.schemas import ComparativoRunRequest, FinalizeRunRequest
from backend.mmm.train.service import (
    cancel_training,
    fetch_comparativo_summary,
    get_training_status,
    reserve_training_job,
    run_comparativo_job,
    run_finalize_job,
)
from backend.responses import ok


router = APIRouter(prefix="/{project_id}/train", tags=["train"])


@router.post("/comparativo")
def run_comparativo(
    project_id: str,
    payload: ComparativoRunRequest,
    background_tasks: BackgroundTasks,
    user=Depends(get_current_user),
    conn=Depends(get_workspace_connection),
    settings=Depends(get_settings),
):
    status_row = reserve_training_job(conn, project_id)
    background_tasks.add_task(
        run_comparativo_job,
        settings,
        user.id,
        project_id,
        payload.use_existing_parameters,
    )
    return ok({"started": True, "project_id": project_id, "status": status_row})


@router.post("/finalize")
def run_finalize(
    project_id: str,
    _payload: FinalizeRunRequest,
    background_tasks: BackgroundTasks,
    user=Depends(get_current_user),
    conn=Depends(get_workspace_connection),
    settings=Depends(get_settings),
):
    status_row = reserve_training_job(conn, project_id)
    background_tasks.add_task(run_finalize_job, settings, user.id, project_id)
    return ok({"started": True, "project_id": project_id, "status": status_row})


@router.get("/comparativo-summary")
def comparativo_summary(project_id: str, _user=Depends(get_current_user), conn=Depends(get_workspace_connection)):
    mappings = get_mapping(conn, project_id)
    activity_channels = [
        str(m["channel_name"])
        for m in mappings
        if m.get("role") == "activity" and m.get("channel_name")
    ]
    return ok(fetch_comparativo_summary(conn, project_id, activity_channels))


@router.get("/status")
def status_train(project_id: str, _user=Depends(get_current_user), conn=Depends(get_workspace_connection)):
    return ok(get_training_status(conn, project_id))


@router.post("/cancel")
def cancel_train(project_id: str, _user=Depends(get_current_user), conn=Depends(get_workspace_connection)):
    return ok(cancel_training(conn, project_id))


@router.post("/import/transformed")
def import_transformed_file(
    project_id: str,
    file: UploadFile = File(...),
    _user=Depends(get_current_user),
    conn=Depends(get_workspace_connection),
):
    payload = json.loads(file.file.read())
    return ok(import_transformed(conn, project_id, payload))


@router.post("/import/parameters")
def import_parameters_file(
    project_id: str,
    file: UploadFile = File(...),
    _user=Depends(get_current_user),
    conn=Depends(get_workspace_connection),
):
    payload = json.loads(file.file.read())
    return ok(import_parameters(conn, project_id, payload))
