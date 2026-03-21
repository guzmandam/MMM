from __future__ import annotations

import json


def save_hyperparams_config(conn, project_id: str, payload: dict) -> None:
    conn.execute(
        """
        UPDATE projects
        SET model_config = ?, updated_at = current_timestamp
        WHERE project_id = ?
        """,
        [json.dumps(payload), project_id],
    )


def get_hyperparams_config(conn, project_id: str) -> dict | None:
    row = conn.execute("SELECT model_config FROM projects WHERE project_id = ?", [project_id]).fetchone()
    if not row or row[0] is None:
        return None
    return json.loads(row[0])


def merge_project_model_config(conn, project_id: str, updates: dict) -> dict:
    row = conn.execute("SELECT model_config FROM projects WHERE project_id = ?", [project_id]).fetchone()
    base: dict = json.loads(row[0]) if row and row[0] else {}
    base.update(updates)
    conn.execute(
        """
        UPDATE projects
        SET model_config = ?, updated_at = current_timestamp
        WHERE project_id = ?
        """,
        [json.dumps(base), project_id],
    )
    return base
