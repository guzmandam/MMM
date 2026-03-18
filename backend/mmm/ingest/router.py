from __future__ import annotations

from fastapi import APIRouter, Depends, File, UploadFile

from backend.dependencies import get_current_user, get_workspace_connection
from backend.mmm.ingest.service import build_preview, build_quality_report, get_activity_series, get_raw_dataframe, parse_csv_upload, store_raw_dataframe
from backend.responses import ok


router = APIRouter(prefix="/{project_id}/ingest", tags=["ingest"])


@router.post("/upload")
def upload_dataset(
    project_id: str,
    file: UploadFile = File(...),
    _user=Depends(get_current_user),
    conn=Depends(get_workspace_connection),
):
    frame = parse_csv_upload(file)
    store_raw_dataframe(conn, project_id, frame)
    return ok({
        "project_id": project_id,
        "rows": len(frame),
        "columns": list(frame.columns),
        "preview": build_preview(frame),
        "quality": build_quality_report(frame),
    })


@router.get("/preview")
def preview_dataset(project_id: str, _user=Depends(get_current_user), conn=Depends(get_workspace_connection)):
    frame = get_raw_dataframe(conn, project_id)
    return ok(build_preview(frame))


@router.get("/quality")
def quality_report(project_id: str, _user=Depends(get_current_user), conn=Depends(get_workspace_connection)):
    frame = get_raw_dataframe(conn, project_id)
    return ok(build_quality_report(frame))


@router.get("/activity_series")
def activity_series(project_id: str, _user=Depends(get_current_user), conn=Depends(get_workspace_connection)):
    return ok(get_activity_series(conn, project_id))
