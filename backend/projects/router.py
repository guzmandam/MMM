from __future__ import annotations

import shutil

from fastapi import APIRouter, Depends, HTTPException, status

from backend.config import get_settings
from backend.dependencies import get_current_user, get_workspace_connection
from backend.projects.schemas import ProjectCreateRequest
from backend.projects.service import (
    ProjectDeletionConflictError,
    create_project,
    delete_project,
    get_project,
    list_projects,
)
from backend.responses import ok


router = APIRouter(prefix="/projects", tags=["projects"])


@router.post("")
def create(payload: ProjectCreateRequest, user=Depends(get_current_user), conn=Depends(get_workspace_connection)):
    project = create_project(conn, user.id, payload.name, payload.description)
    return ok(project.model_dump())


@router.get("")
def list_all(user=Depends(get_current_user), conn=Depends(get_workspace_connection)):
    return ok([project.model_dump() for project in list_projects(conn, user.id)])


@router.get("/{project_id}")
def get_one(project_id: str, user=Depends(get_current_user), conn=Depends(get_workspace_connection)):
    project = get_project(conn, user.id, project_id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    return ok(project.model_dump())


@router.delete("/{project_id}")
def delete_one(
    project_id: str,
    user=Depends(get_current_user),
    conn=Depends(get_workspace_connection),
    settings=Depends(get_settings),
):
    try:
        deleted = delete_project(conn, user.id, project_id)
    except ProjectDeletionConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    shutil.rmtree(settings.exports_dir / project_id, ignore_errors=True)
    return ok({"deleted": True, "project_id": project_id})
