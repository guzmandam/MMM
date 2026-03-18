from __future__ import annotations

import re
from io import BytesIO

import pandas as pd
from fastapi import HTTPException, UploadFile, status

from backend.mmm.common.dataset import parse_dates


def _raw_table_name(project_id: str) -> str:
    safe = re.sub(r"[^a-zA-Z0-9_]", "_", project_id)
    return f"raw_csv_{safe}"


def parse_csv_upload(upload: UploadFile) -> pd.DataFrame:
    if not upload.filename or not upload.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only CSV uploads are supported")
    payload = upload.file.read()
    if not payload:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty")
    return pd.read_csv(BytesIO(payload))


def store_raw_dataframe(conn, project_id: str, frame: pd.DataFrame) -> None:
    table = _raw_table_name(project_id)
    conn.register("_upload_df", frame)
    conn.execute(f'CREATE OR REPLACE TABLE "{table}" AS SELECT * FROM _upload_df')
    conn.unregister("_upload_df")

    conn.execute("DELETE FROM raw_columns WHERE project_id = ?", [project_id])
    column_rows = []
    for column in frame.columns:
        sample = frame[column].iloc[0] if len(frame) else None
        column_rows.append((project_id, column, str(frame[column].dtype), None if pd.isna(sample) else str(sample)))
    if column_rows:
        conn.executemany(
            "INSERT INTO raw_columns (project_id, column_name, data_type, sample_value) VALUES (?, ?, ?, ?)",
            column_rows,
        )


def get_raw_dataframe(conn, project_id: str) -> pd.DataFrame:
    table = _raw_table_name(project_id)
    try:
        return conn.execute(f'SELECT * FROM "{table}"').df()
    except Exception:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No uploaded dataset for project")


def infer_granularity(date_series: pd.Series) -> str:
    parsed = parse_dates(date_series)
    diffs = parsed.sort_values().dropna().diff().dt.days.dropna()
    if diffs.empty:
        return "unknown"
    median_days = float(diffs.median())
    if median_days <= 10:
        return "weekly"
    if median_days <= 35:
        return "monthly"
    return "unknown"


def build_preview(frame: pd.DataFrame) -> dict:
    columns = []
    for column in frame.columns:
        sample = frame[column].iloc[0] if len(frame) else None
        columns.append(
            {
                "name": column,
                "dtype": str(frame[column].dtype),
                "sample": None if pd.isna(sample) else str(sample),
            }
        )
    rows = frame.head(10).replace({pd.NA: None}).to_dict("records")
    return {"columns": columns, "rows": rows}


def get_activity_series(conn, project_id: str) -> dict:
    table = _raw_table_name(project_id)
    try:
        frame = conn.execute(f'SELECT * FROM "{table}"').df()
    except Exception:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No uploaded dataset for project")

    rows = conn.execute(
        "SELECT column_name, role, channel_name FROM column_mappings WHERE project_id = ?",
        [project_id],
    ).fetchall()
    if not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No mapping saved for project")

    date_col = next((r[0] for r in rows if r[1] == "date"), None)
    target_col = next((r[0] for r in rows if r[1] == "target"), None)
    activity_rows = [(r[0], r[2]) for r in rows if r[1] == "activity"]

    if not date_col or not target_col or not activity_rows:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Mapping missing date, target or activity columns")

    frame = frame.copy()
    frame[date_col] = parse_dates(frame[date_col])
    agg: dict[str, object] = {target_col: "mean"}
    for col, _ in activity_rows:
        agg[col] = "mean"

    grouped = frame.groupby(date_col, as_index=True)[list(agg.keys())].mean().reset_index()
    grouped = grouped.sort_values(date_col)

    dates = grouped[date_col].dt.date.astype(str).tolist()
    target_values = grouped[target_col].fillna(0).tolist()
    channels: dict[str, list[float]] = {}
    for col, channel_name in activity_rows:
        key = channel_name or col
        channels[key] = grouped[col].fillna(0).tolist()

    return {"dates": dates, "target": target_values, "channels": channels}


def build_quality_report(frame: pd.DataFrame) -> dict:
    missing_by_column = {column: int(frame[column].isna().sum()) for column in frame.columns}
    zero_rates = {}
    for column in frame.columns:
        if pd.api.types.is_numeric_dtype(frame[column]):
            zero_rates[column] = float((frame[column].fillna(0) == 0).mean())

    date_column = next((col for col in frame.columns if col.lower() in {"date", "time"}), frame.columns[0])
    parsed_dates = parse_dates(frame[date_column])
    return {
        "row_count": int(len(frame)),
        "column_count": int(len(frame.columns)),
        "granularity": infer_granularity(frame[date_column]),
        "missing_by_column": missing_by_column,
        "zero_rates": zero_rates,
        "date_range": {
            "start": None if parsed_dates.isna().all() else parsed_dates.min().date().isoformat(),
            "end": None if parsed_dates.isna().all() else parsed_dates.max().date().isoformat(),
        },
    }
