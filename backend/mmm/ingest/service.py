from __future__ import annotations

import json
from io import BytesIO

import pandas as pd
from fastapi import HTTPException, UploadFile, status

from backend.mmm.common.dataset import parse_dates, records_to_dataframe
from backend.mmm.common.math_utils import safe_float


def parse_csv_upload(upload: UploadFile) -> pd.DataFrame:
    if not upload.filename or not upload.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only CSV uploads are supported")
    payload = upload.file.read()
    if not payload:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty")
    return pd.read_csv(BytesIO(payload))


def store_raw_dataframe(conn, project_id: str, frame: pd.DataFrame) -> None:
    conn.execute("DELETE FROM raw_data WHERE project_id = ?", [project_id])
    conn.execute("DELETE FROM raw_columns WHERE project_id = ?", [project_id])
    rows = [(project_id, int(idx), json.dumps(record, default=str)) for idx, record in enumerate(frame.to_dict("records"))]
    if rows:
        conn.executemany("INSERT INTO raw_data (project_id, row_id, data) VALUES (?, ?, ?)", rows)

    column_rows = []
    for column in frame.columns:
        sample = frame[column].iloc[0] if len(frame) else None
        column_rows.append((project_id, column, str(frame[column].dtype), None if pd.isna(sample) else str(sample)))
    if column_rows:
        conn.executemany(
            """
            INSERT INTO raw_columns (project_id, column_name, data_type, sample_value)
            VALUES (?, ?, ?, ?)
            """,
            column_rows,
        )


def get_raw_dataframe(conn, project_id: str) -> pd.DataFrame:
    rows = conn.execute(
        "SELECT data FROM raw_data WHERE project_id = ? ORDER BY row_id",
        [project_id],
    ).fetchall()
    if not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No uploaded dataset for project")
    return records_to_dataframe(rows)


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
