from __future__ import annotations

import uuid

from backend.mmm.ingest.service import _raw_table_name
from backend.projects.schemas import ProjectResponse


class ProjectDeletionConflictError(Exception):
    pass


def create_project(conn, user_id: str, name: str, description: str) -> ProjectResponse:
    project_id = str(uuid.uuid4())
    conn.execute(
        """
        INSERT INTO projects (project_id, user_id, name, description)
        VALUES (?, ?, ?, ?)
        """,
        [project_id, user_id, name, description],
    )
    return ProjectResponse(project_id=project_id, name=name, description=description)


def list_projects(conn, user_id: str) -> list[ProjectResponse]:
    rows = conn.execute(
        """
        SELECT project_id, name, description, target_column, date_column, geo_column, granularity
        FROM projects
        WHERE user_id = ?
        ORDER BY updated_at DESC, created_at DESC
        """,
        [user_id],
    ).fetchall()
    return [ProjectResponse(**dict(zip([d[0] for d in conn.description], row))) for row in rows]


def get_project(conn, user_id: str, project_id: str) -> ProjectResponse | None:
    row = conn.execute(
        """
        SELECT project_id, name, description, target_column, date_column, geo_column, granularity
        FROM projects
        WHERE user_id = ? AND project_id = ?
        """,
        [user_id, project_id],
    ).fetchone()
    if not row:
        return None
    keys = [d[0] for d in conn.description]
    return ProjectResponse(**dict(zip(keys, row)))


def delete_project(conn, user_id: str, project_id: str) -> bool:
    project_exists = conn.execute(
        "SELECT 1 FROM projects WHERE user_id = ? AND project_id = ?",
        [user_id, project_id],
    ).fetchone()
    if not project_exists:
        return False

    training_status = conn.execute(
        "SELECT status FROM training_jobs WHERE project_id = ?",
        [project_id],
    ).fetchone()
    if training_status and training_status[0] == "running":
        raise ProjectDeletionConflictError("Cancel the running training job before deleting this project")

    tables = [
        "raw_data",
        "raw_columns",
        "column_mappings",
        "panel_data",
        "hyperparameters",
        "transformed_data",
        "model_results",
        "model_predictions",
        "model_diagnostics",
        "model_family_benchmark",
        "model_results_candidate",
        "model_predictions_candidate",
        "model_diagnostics_candidate",
        "roi_results",
        "beta_priors",
        "model_uncertainty",
        "training_jobs",
        "export_history",
    ]
    for table in tables:
        conn.execute(f"DELETE FROM {table} WHERE project_id = ?", [project_id])
    raw_table = _raw_table_name(project_id)
    conn.execute(f'DROP TABLE IF EXISTS "{raw_table}"')
    result = conn.execute(
        "DELETE FROM projects WHERE project_id = ?",
        [project_id],
    )
    return result.rowcount > 0
