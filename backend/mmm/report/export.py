from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime
from io import BytesIO
from pathlib import Path

import openpyxl
from openpyxl.styles import Font

from backend.mmm.report.service import assemble_report_data


def _json_default(value):
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


def _record_export(conn, project_id: str, export_type: str, file_path: Path, created_by: str) -> None:
    file_size_mb = file_path.stat().st_size / (1024 * 1024) if file_path.exists() else 0.0
    conn.execute(
        """
        INSERT INTO export_history (export_id, project_id, export_type, file_path, file_size_mb, created_by)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        [str(uuid.uuid4()), project_id, export_type, str(file_path), file_size_mb, created_by],
    )


def export_json_report(conn, project_id: str, export_dir: Path, created_by: str) -> Path:
    export_dir.mkdir(parents=True, exist_ok=True)
    payload = assemble_report_data(conn, project_id)
    file_path = export_dir / f"report_{datetime.now(UTC).strftime('%Y%m%d_%H%M%S')}.json"
    file_path.write_text(json.dumps(payload, indent=2, default=_json_default), encoding="utf-8")
    _record_export(conn, project_id, "json", file_path, created_by)
    return file_path


def export_parameters(conn, project_id: str, export_dir: Path, created_by: str) -> Path:
    export_dir.mkdir(parents=True, exist_ok=True)
    project_row = conn.execute(
        "SELECT name, granularity, model_config FROM projects WHERE project_id = ?",
        [project_id],
    ).fetchone()
    mapping_rows = conn.execute(
        "SELECT column_name, role, channel_name, sign_constraint, data_type FROM column_mappings WHERE project_id = ? ORDER BY column_name",
        [project_id],
    ).fetchall()
    hyperparameter_rows = conn.execute(
        """
        SELECT channel_name, lambda_val, alpha_val, gamma_val, metric_name, metric_value, n_trials, optimized_at
        FROM hyperparameters WHERE project_id = ? ORDER BY channel_name
        """,
        [project_id],
    ).fetchall()
    beta_rows = conn.execute(
        "SELECT variable_name, prior_value, method FROM beta_priors WHERE project_id = ? ORDER BY variable_name",
        [project_id],
    ).fetchall()
    payload = {
        "project_id": project_id,
        "project_name": project_row[0] if project_row else project_id,
        "export_date": datetime.now(UTC).isoformat(),
        "model_version": "dlm_like_v1",
        "column_mapping": [
            {
                "column": row[0],
                "role": row[1],
                "channel": row[2],
                "sign_constraint": row[3],
                "data_type": row[4],
            }
            for row in mapping_rows
        ],
        "hyperparameters": [
            {
                "channel": row[0],
                "lambda": row[1],
                "alpha": row[2],
                "gamma": row[3],
                "optimization_metric": row[4],
                "metric_value": row[5],
                "n_trials": row[6],
                "optimized_at": str(row[7]),
            }
            for row in hyperparameter_rows
        ],
        "model_config": json.loads(project_row[2]) if project_row and project_row[2] else {},
        "beta_priors": {
            "method": beta_rows[0][2] if beta_rows else "ridge",
            "priors": {row[0]: row[1] for row in beta_rows},
        },
        "date_config": {"granularity": project_row[1] if project_row else None},
    }
    file_path = export_dir / f"parameters_{datetime.now(UTC).strftime('%Y%m%d_%H%M%S')}.json"
    file_path.write_text(json.dumps(payload, indent=2, default=_json_default), encoding="utf-8")
    _record_export(conn, project_id, "parameters", file_path, created_by)
    return file_path


def export_transformed(conn, project_id: str, export_dir: Path, created_by: str) -> Path:
    export_dir.mkdir(parents=True, exist_ok=True)
    rows = conn.execute(
        """
        SELECT geo, time_period, channel_name, raw_activity, after_adstock, after_saturation
        FROM transformed_data
        WHERE project_id = ?
        ORDER BY time_period, geo, channel_name
        """,
        [project_id],
    ).fetchall()
    periods = sorted({str(row[1]) for row in rows})
    geos = sorted({row[0] for row in rows})
    channels = sorted({row[2] for row in rows})
    payload = {
        "project_id": project_id,
        "export_date": datetime.now(UTC).isoformat(),
        "granularity": conn.execute("SELECT granularity FROM projects WHERE project_id = ?", [project_id]).fetchone()[0],
        "transformed_data": [
            {
                "geo": row[0],
                "time_period": str(row[1]),
                "channel": row[2],
                "raw_activity": row[3],
                "after_adstock": row[4],
                "after_saturation": row[5],
            }
            for row in rows
        ],
        "metadata": {
            "n_geos": len(geos),
            "n_periods": len(periods),
            "n_channels": len(channels),
            "total_rows": len(rows),
        },
    }
    file_path = export_dir / f"transformed_{datetime.now(UTC).strftime('%Y%m%d_%H%M%S')}.json"
    file_path.write_text(json.dumps(payload, indent=2, default=_json_default), encoding="utf-8")
    _record_export(conn, project_id, "transformed", file_path, created_by)
    return file_path


def import_parameters(conn, project_id: str, payload: dict) -> dict:
    conn.execute("DELETE FROM column_mappings WHERE project_id = ?", [project_id])
    conn.execute("DELETE FROM hyperparameters WHERE project_id = ?", [project_id])
    conn.execute("DELETE FROM beta_priors WHERE project_id = ?", [project_id])

    for row in payload.get("column_mapping", []):
        conn.execute(
            """
            INSERT INTO column_mappings (project_id, column_name, role, channel_name, sign_constraint, data_type)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            [
                project_id,
                row["column"],
                row["role"],
                row.get("channel"),
                row.get("sign_constraint", "none"),
                row.get("data_type"),
            ],
        )

    for row in payload.get("hyperparameters", []):
        conn.execute(
            """
            INSERT INTO hyperparameters (project_id, channel_name, lambda_val, alpha_val, gamma_val, metric_name, metric_value, n_trials, optimized_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                project_id,
                row["channel"],
                row["lambda"],
                row["alpha"],
                row["gamma"],
                row.get("optimization_metric", "rmse"),
                row.get("metric_value", 0.0),
                row.get("n_trials", 0),
                row.get("optimized_at", datetime.now(UTC).isoformat()),
            ],
        )

    for variable_name, prior_value in payload.get("beta_priors", {}).get("priors", {}).items():
        conn.execute(
            """
            INSERT INTO beta_priors (project_id, variable_name, prior_value, method)
            VALUES (?, ?, ?, ?)
            """,
            [
                project_id,
                variable_name,
                prior_value,
                payload.get("beta_priors", {}).get("method", "ridge"),
            ],
        )

    model_config = payload.get("model_config", {})
    conn.execute(
        """
        UPDATE projects
        SET model_config = ?, granularity = COALESCE(?, granularity)
        WHERE project_id = ?
        """,
        [json.dumps(model_config), payload.get("date_config", {}).get("granularity"), project_id],
    )
    return {"imported": True}


def import_transformed(conn, project_id: str, payload: dict) -> dict:
    conn.execute("DELETE FROM transformed_data WHERE project_id = ?", [project_id])
    rows = []
    for row in payload.get("transformed_data", []):
        rows.append(
            (
                project_id,
                row["geo"],
                row["time_period"],
                row["channel"],
                row.get("raw_activity", 0.0),
                row.get("after_adstock", row.get("raw_activity", 0.0)),
                row["after_saturation"],
            )
        )
    if rows:
        conn.executemany(
            """
            INSERT INTO transformed_data (project_id, geo, time_period, channel_name, raw_activity, after_adstock, after_saturation)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            rows,
        )
    return {"rows_imported": len(rows)}


def export_excel(conn, project_id: str, export_dir: Path, created_by: str) -> Path:
    export_dir.mkdir(parents=True, exist_ok=True)
    report = assemble_report_data(conn, project_id)
    wb = openpyxl.Workbook()
    wb.remove(wb.active)

    def add_sheet(title: str, headers: list[str], rows: list[list]):
        ws = wb.create_sheet(title)
        ws.append(headers)
        for cell in ws[1]:
            cell.font = Font(bold=True)
        for row in rows:
            ws.append(row)
        return ws

    summary_rows = [
        ["Project", report["project"].get("name", project_id)],
        ["Granularity", report["project"].get("granularity")],
        ["Generated At", report["metadata"]["generated_at"]],
        ["Narrative", report["narrative"]["summary"]],
    ]
    add_sheet("Summary", ["Field", "Value"], summary_rows)

    contribution_rows = []
    for row in report["contributions"]["time_series"]:
        keys = sorted(row.keys())
        if not contribution_rows:
            contribution_headers = keys
        contribution_rows.append([row.get(key) for key in keys])
    if report["contributions"]["time_series"]:
        add_sheet("Contributions", contribution_headers, contribution_rows)

    beta_headers = ["time_period", *report["dynamic_betas"]["channels"].keys()]
    beta_rows = []
    for idx, period in enumerate(report["dynamic_betas"]["time_periods"]):
        beta_rows.append([period, *[values[idx] for values in report["dynamic_betas"]["channels"].values()]])
    add_sheet("Dynamic_Betas", beta_headers, beta_rows)

    saturation_rows = []
    for curve in report["saturation_curves"]:
        for point in curve["curve_points"]:
            saturation_rows.append([curve["channel"], point["spend_normalized"], point["response_normalized"]])
    add_sheet("Saturation", ["channel", "spend_normalized", "response_normalized"], saturation_rows)

    roi_rows = [
        [
            row["channel"],
            row["total_spend"],
            row["total_contribution"],
            row["avg_roi"],
            row["marginal_roi"],
            row["efficiency_ratio"],
            row["status"],
            row["recommendation"],
        ]
        for row in report["roi"]["summary_table"]
    ]
    add_sheet(
        "ROI",
        ["channel", "total_spend", "total_contribution", "avg_roi", "marginal_roi", "efficiency_ratio", "status", "recommendation"],
        roi_rows,
    )

    diagnostic_rows = [
        [row["metric_name"], row["metric_value"], row["status"], row["thresholds"], row["explanation"]]
        for row in report["validations"]["diagnostics"]
    ]
    add_sheet("Validation", ["metric_name", "metric_value", "status", "thresholds", "explanation"], diagnostic_rows)

    file_path = export_dir / f"report_{datetime.now(UTC).strftime('%Y%m%d_%H%M%S')}.xlsx"
    wb.save(file_path)
    _record_export(conn, project_id, "excel", file_path, created_by)
    return file_path
