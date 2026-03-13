from __future__ import annotations

import json
from dataclasses import dataclass

import pandas as pd


@dataclass(slots=True)
class MappingBundle:
    target: str
    date: str
    geo: str
    activities: dict[str, str]
    spends: dict[str, str]
    controls: list[str]
    competitors: list[str]
    ignored: list[str]


def records_to_dataframe(records: list[tuple[str]]) -> pd.DataFrame:
    return pd.DataFrame([json.loads(item[0]) for item in records])


def parse_dates(series: pd.Series) -> pd.Series:
    parsed = pd.to_datetime(series, errors="coerce", format="%Y%m%d")
    if parsed.isna().all():
        parsed = pd.to_datetime(series, errors="coerce")
    return parsed.dt.tz_localize(None)


def mapping_bundle_from_rows(mappings: list[dict]) -> MappingBundle:
    target = next(item["column_name"] for item in mappings if item["role"] == "target")
    date = next(item["column_name"] for item in mappings if item["role"] == "date")
    geo = next(item["column_name"] for item in mappings if item["role"] == "geo")
    activities = {
        item["channel_name"]: item["column_name"]
        for item in mappings
        if item["role"] == "activity" and item.get("channel_name")
    }
    spends = {
        item["channel_name"]: item["column_name"]
        for item in mappings
        if item["role"] == "spend" and item.get("channel_name")
    }
    controls = [item["column_name"] for item in mappings if item["role"] == "control"]
    competitors = [item["column_name"] for item in mappings if item["role"] == "competitor"]
    ignored = [item["column_name"] for item in mappings if item["role"] == "ignore"]
    return MappingBundle(
        target=target,
        date=date,
        geo=geo,
        activities=activities,
        spends=spends,
        controls=controls,
        competitors=competitors,
        ignored=ignored,
    )


def prepare_modeling_frame(frame: pd.DataFrame, mappings: list[dict]) -> tuple[pd.DataFrame, MappingBundle]:
    bundle = mapping_bundle_from_rows(mappings)
    prepared = frame.copy()
    prepared[bundle.date] = parse_dates(prepared[bundle.date])
    prepared = prepared.sort_values([bundle.geo, bundle.date]).reset_index(drop=True)
    numeric_columns = [
        bundle.target,
        *bundle.activities.values(),
        *bundle.spends.values(),
        *bundle.controls,
        *bundle.competitors,
    ]
    for column in numeric_columns:
        if column in prepared.columns:
            prepared[column] = pd.to_numeric(prepared[column], errors="coerce").fillna(0.0)
    return prepared, bundle
