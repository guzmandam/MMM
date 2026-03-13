from __future__ import annotations

from fastapi import APIRouter, Depends

from backend.dependencies import get_current_user, get_workspace_connection
from backend.mmm.ingest.service import get_raw_dataframe
from backend.mmm.mapping.schemas import MappingConfigureRequest
from backend.mmm.mapping.service import auto_detect_roles, build_panel_data, get_mapping, persist_mapping, validate_mapping
from backend.responses import ok


router = APIRouter(prefix="/{project_id}/mapping", tags=["mapping"])


@router.get("/current")
def current_mapping(project_id: str, _user=Depends(get_current_user), conn=Depends(get_workspace_connection)):
    mappings = get_mapping(conn, project_id)
    if not mappings:
        frame = get_raw_dataframe(conn, project_id)
        mappings = auto_detect_roles(frame)
    return ok({"mappings": mappings})


@router.post("/validate")
def validate_current_mapping(project_id: str, payload: MappingConfigureRequest, _user=Depends(get_current_user), conn=Depends(get_workspace_connection)):
    frame = get_raw_dataframe(conn, project_id)
    valid, issues, summary = validate_mapping(frame, [item.model_dump() for item in payload.mappings])
    return ok({"valid": valid, "issues": issues, "summary": summary})


@router.post("/configure")
def configure_mapping(project_id: str, payload: MappingConfigureRequest, _user=Depends(get_current_user), conn=Depends(get_workspace_connection)):
    frame = get_raw_dataframe(conn, project_id)
    mappings = [item.model_dump() for item in payload.mappings]
    valid, issues, summary = validate_mapping(frame, mappings)
    if valid:
        persist_mapping(conn, project_id, mappings, summary)
        panel_status = build_panel_data(conn, project_id)
    else:
        panel_status = {"valid": False, "issues": issues, "summary": summary}
    return ok({"valid": valid, "issues": issues, "summary": panel_status["summary"]})
