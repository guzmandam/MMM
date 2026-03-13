from __future__ import annotations

import re

import pandas as pd

from backend.mmm.common.dataset import parse_dates
from backend.mmm.common.sparsity import analyze_sparsity
from backend.mmm.ingest.service import get_raw_dataframe, infer_granularity


ROLE_IGNORE = "ignore"


def auto_detect_roles(frame: pd.DataFrame) -> list[dict]:
    mappings: list[dict] = []
    for column in frame.columns:
        lower = column.lower()
        role = ROLE_IGNORE
        channel_name = None
        sign_constraint = "none"
        if lower == "geo":
            role = "geo"
        elif lower in {"time", "date"}:
            role = "date"
        elif lower in {"conversions", "sales", "revenue"}:
            role = "target"
        elif lower.startswith("column") and frame[column].fillna(0).astype(str).str.fullmatch(r"\d+").all():
            role = ROLE_IGNORE
        elif lower.startswith("organic"):
            role = "control"
        elif lower.endswith("_impression") or lower.endswith("_impressions") or lower.endswith("_clicks"):
            role = "activity"
            channel_name = column.split("_")[0]
        elif lower.endswith("_spend"):
            role = "spend"
            channel_name = column.split("_")[0]
        elif "competitor" in lower:
            role = "competitor"
            sign_constraint = "negative"
        elif lower in {"population", "promo", "gqv"}:
            role = "control"
        mappings.append(
            {
                "column_name": column,
                "role": role,
                "channel_name": channel_name,
                "sign_constraint": sign_constraint,
                "data_type": str(frame[column].dtype),
            }
        )
    return mappings


def validate_mapping(frame: pd.DataFrame, mappings: list[dict]) -> tuple[bool, list[str], dict]:
    issues: list[str] = []
    by_role = {}
    for mapping in mappings:
        by_role.setdefault(mapping["role"], []).append(mapping)

    if len(by_role.get("target", [])) != 1:
        issues.append("Exactly one target column is required.")
    if len(by_role.get("date", [])) != 1:
        issues.append("Exactly one date column is required.")
    if len(by_role.get("geo", [])) != 1:
        issues.append("Exactly one geo column is required.")
    if not by_role.get("activity"):
        issues.append("At least one activity column is required.")

    activity_channels = {item.get("channel_name") for item in by_role.get("activity", [])}
    spend_channels = {item.get("channel_name") for item in by_role.get("spend", [])}
    overlap = sorted(channel for channel in activity_channels & spend_channels if channel)
    if not overlap:
        issues.append("At least one spend column matching an activity channel is required for ROI.")

    for channel in overlap:
        activity_count = sum(1 for item in by_role["activity"] if item.get("channel_name") == channel)
        spend_count = sum(1 for item in by_role["spend"] if item.get("channel_name") == channel)
        if activity_count != 1 or spend_count != 1:
            issues.append(f"Channel {channel} must have exactly one activity and one spend column.")

    date_column = by_role.get("date", [{}])[0].get("column_name")
    if date_column:
        parsed = parse_dates(frame[date_column])
        if parsed.isna().any():
            issues.append("Date column contains unparseable values.")

    summary = {
        "target": by_role.get("target", [{}])[0].get("column_name", ""),
        "date": by_role.get("date", [{}])[0].get("column_name", ""),
        "geo": by_role.get("geo", [{}])[0].get("column_name", ""),
        "activity_channels": len(activity_channels - {None}),
        "control_columns": len(by_role.get("control", [])),
        "granularity": infer_granularity(frame[date_column]) if date_column else "unknown",
    }
    return (len(issues) == 0, issues, summary)


def persist_mapping(conn, project_id: str, mappings: list[dict], summary: dict) -> None:
    conn.execute("DELETE FROM column_mappings WHERE project_id = ?", [project_id])
    conn.executemany(
        """
        INSERT INTO column_mappings (project_id, column_name, role, channel_name, sign_constraint, data_type)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        [
            (
                project_id,
                item["column_name"],
                item["role"],
                item.get("channel_name"),
                item.get("sign_constraint", "none"),
                item.get("data_type"),
            )
            for item in mappings
        ],
    )
    conn.execute(
        """
        UPDATE projects
        SET target_column = ?, date_column = ?, geo_column = ?, granularity = ?, updated_at = current_timestamp
        WHERE project_id = ?
        """,
        [summary["target"], summary["date"], summary["geo"], summary["granularity"], project_id],
    )


def get_mapping(conn, project_id: str) -> list[dict]:
    rows = conn.execute(
        """
        SELECT column_name, role, channel_name, sign_constraint, data_type
        FROM column_mappings
        WHERE project_id = ?
        ORDER BY column_name
        """,
        [project_id],
    ).fetchall()
    keys = [d[0] for d in conn.description]
    return [dict(zip(keys, row)) for row in rows]


def build_panel_data(conn, project_id: str) -> dict:
    frame = get_raw_dataframe(conn, project_id)
    mappings = get_mapping(conn, project_id)
    valid, issues, summary = validate_mapping(frame, mappings)
    if not valid:
        return {"valid": False, "issues": issues, "summary": summary}

    mapping_by_role = {}
    for item in mappings:
        mapping_by_role.setdefault(item["role"], []).append(item)

    date_column = mapping_by_role["date"][0]["column_name"]
    geo_column = mapping_by_role["geo"][0]["column_name"]
    frame = frame.copy()
    frame[date_column] = parse_dates(frame[date_column])

    value_columns = [item["column_name"] for item in mappings if item["role"] not in {"ignore", "date", "geo"}]
    panel_df = frame[[geo_column, date_column, *value_columns]].copy()
    panel_df[date_column] = panel_df[date_column].dt.date.astype(str)
    for column in value_columns:
        panel_df[column] = pd.to_numeric(panel_df[column], errors="coerce").fillna(0.0)
    panel_df = panel_df.melt(
        id_vars=[geo_column, date_column],
        value_vars=value_columns,
        var_name="column_name",
        value_name="value",
    )
    panel_df.insert(0, "project_id", project_id)
    panel_df = panel_df.rename(columns={geo_column: "geo", date_column: "time_period"})

    conn.execute("DELETE FROM panel_data WHERE project_id = ?", [project_id])
    if not panel_df.empty:
        conn.register("panel_df", panel_df)
        conn.execute(
            """
            INSERT INTO panel_data (project_id, geo, time_period, column_name, value)
            SELECT project_id, geo, CAST(time_period AS DATE), column_name, value
            FROM panel_df
            """
        )
        conn.unregister("panel_df")

    sparse_channels = {}
    for item in mapping_by_role.get("activity", []):
        values = frame[item["column_name"]].fillna(0).astype(float).to_numpy()
        sparse_channels[item["channel_name"]] = analyze_sparsity(values).zero_pct
    summary["sparse_channels"] = sparse_channels
    return {"valid": True, "issues": [], "summary": summary}
