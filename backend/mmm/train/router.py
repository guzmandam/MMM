from __future__ import annotations

import json

from fastapi import APIRouter, BackgroundTasks, Depends, File, UploadFile
from fastapi.responses import FileResponse

from backend.config import get_settings
from backend.dependencies import get_current_user, get_workspace_connection
from backend.mmm.report.export import import_parameters, import_transformed
from backend.mmm.train.schemas import TrainRunRequest
from backend.mmm.train.service import cancel_training, get_training_status, reserve_training_job, run_training_job
from backend.responses import ok


router = APIRouter(prefix="/{project_id}/train", tags=["train"])


@router.post("/run")
def run_train(
    project_id: str,
    payload: TrainRunRequest,
    background_tasks: BackgroundTasks,
    user=Depends(get_current_user),
    conn=Depends(get_workspace_connection),
    settings=Depends(get_settings),
):
    status_row = reserve_training_job(conn, project_id)
    background_tasks.add_task(run_training_job, settings, user.id, project_id, payload.use_existing_parameters)
    return ok({"started": True, "project_id": project_id, "status": status_row})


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
