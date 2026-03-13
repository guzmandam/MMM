from __future__ import annotations

from fastapi import APIRouter, Depends
from fastapi.responses import FileResponse

from backend.config import get_settings
from backend.dependencies import get_current_user, get_workspace_connection
from backend.mmm.report.export import export_excel, export_json_report, export_parameters, export_transformed
from backend.mmm.report.service import assemble_report_data
from backend.responses import ok


router = APIRouter(prefix="/{project_id}/report", tags=["report"])


@router.get("/full")
def full_report(project_id: str, _user=Depends(get_current_user), conn=Depends(get_workspace_connection)):
    return ok(assemble_report_data(conn, project_id))


@router.get("/narrative")
def narrative(project_id: str, _user=Depends(get_current_user), conn=Depends(get_workspace_connection)):
    return ok(assemble_report_data(conn, project_id)["narrative"])


@router.get("/export/json")
def export_json(project_id: str, user=Depends(get_current_user), conn=Depends(get_workspace_connection), settings=Depends(get_settings)):
    file_path = export_json_report(conn, project_id, settings.exports_dir / project_id, user.id)
    return FileResponse(path=file_path, filename=file_path.name, media_type="application/json")


@router.get("/export/params")
def export_params(project_id: str, user=Depends(get_current_user), conn=Depends(get_workspace_connection), settings=Depends(get_settings)):
    file_path = export_parameters(conn, project_id, settings.exports_dir / project_id, user.id)
    return FileResponse(path=file_path, filename=file_path.name, media_type="application/json")


@router.get("/export/excel")
def export_excel_report(project_id: str, user=Depends(get_current_user), conn=Depends(get_workspace_connection), settings=Depends(get_settings)):
    file_path = export_excel(conn, project_id, settings.exports_dir / project_id, user.id)
    return FileResponse(
        path=file_path,
        filename=file_path.name,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )


@router.post("/export/transformed")
def export_transformed_report(project_id: str, user=Depends(get_current_user), conn=Depends(get_workspace_connection), settings=Depends(get_settings)):
    file_path = export_transformed(conn, project_id, settings.exports_dir / project_id, user.id)
    return FileResponse(path=file_path, filename=file_path.name, media_type="application/json")
