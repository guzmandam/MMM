from __future__ import annotations

from pathlib import Path

import duckdb


DUCKDB_DDL = """
CREATE TABLE IF NOT EXISTS projects (
    project_id VARCHAR PRIMARY KEY,
    user_id VARCHAR NOT NULL,
    name VARCHAR NOT NULL,
    description VARCHAR DEFAULT '',
    target_column VARCHAR,
    date_column VARCHAR,
    geo_column VARCHAR,
    granularity VARCHAR,
    model_config JSON,
    created_at TIMESTAMP DEFAULT current_timestamp,
    updated_at TIMESTAMP DEFAULT current_timestamp
);

CREATE TABLE IF NOT EXISTS raw_data (
    project_id VARCHAR NOT NULL,
    row_id INTEGER NOT NULL,
    data JSON NOT NULL,
    PRIMARY KEY (project_id, row_id)
);

CREATE TABLE IF NOT EXISTS raw_columns (
    project_id VARCHAR NOT NULL,
    column_name VARCHAR NOT NULL,
    data_type VARCHAR,
    sample_value VARCHAR,
    PRIMARY KEY (project_id, column_name)
);

CREATE TABLE IF NOT EXISTS column_mappings (
    project_id VARCHAR NOT NULL,
    column_name VARCHAR NOT NULL,
    role VARCHAR NOT NULL,
    channel_name VARCHAR,
    sign_constraint VARCHAR DEFAULT 'none',
    data_type VARCHAR,
    PRIMARY KEY (project_id, column_name)
);

CREATE TABLE IF NOT EXISTS panel_data (
    project_id VARCHAR NOT NULL,
    geo VARCHAR NOT NULL,
    time_period DATE NOT NULL,
    column_name VARCHAR NOT NULL,
    value DOUBLE,
    PRIMARY KEY (project_id, geo, time_period, column_name)
);

CREATE TABLE IF NOT EXISTS hyperparameters (
    project_id VARCHAR NOT NULL,
    channel_name VARCHAR NOT NULL,
    lambda_val DOUBLE NOT NULL,
    alpha_val DOUBLE NOT NULL,
    gamma_val DOUBLE NOT NULL,
    metric_name VARCHAR NOT NULL,
    metric_value DOUBLE NOT NULL,
    n_trials INTEGER NOT NULL,
    optimized_at TIMESTAMP DEFAULT current_timestamp,
    PRIMARY KEY (project_id, channel_name)
);

CREATE TABLE IF NOT EXISTS transformed_data (
    project_id VARCHAR NOT NULL,
    geo VARCHAR NOT NULL,
    time_period DATE NOT NULL,
    channel_name VARCHAR NOT NULL,
    raw_activity DOUBLE NOT NULL,
    after_adstock DOUBLE NOT NULL,
    after_saturation DOUBLE NOT NULL,
    PRIMARY KEY (project_id, geo, time_period, channel_name)
);

CREATE TABLE IF NOT EXISTS model_results (
    project_id VARCHAR NOT NULL,
    geo VARCHAR NOT NULL,
    time_period DATE NOT NULL,
    component VARCHAR NOT NULL,
    beta_value DOUBLE,
    contribution DOUBLE NOT NULL,
    PRIMARY KEY (project_id, geo, time_period, component)
);

CREATE TABLE IF NOT EXISTS model_predictions (
    project_id VARCHAR NOT NULL,
    geo VARCHAR NOT NULL,
    time_period DATE NOT NULL,
    actual DOUBLE NOT NULL,
    predicted DOUBLE NOT NULL,
    residual DOUBLE NOT NULL,
    PRIMARY KEY (project_id, geo, time_period)
);

CREATE TABLE IF NOT EXISTS model_diagnostics (
    project_id VARCHAR NOT NULL,
    metric_name VARCHAR NOT NULL,
    metric_value DOUBLE NOT NULL,
    thresholds VARCHAR NOT NULL,
    status VARCHAR NOT NULL,
    explanation VARCHAR NOT NULL,
    what_it_means VARCHAR NOT NULL,
    PRIMARY KEY (project_id, metric_name)
);

CREATE TABLE IF NOT EXISTS model_family_benchmark (
    project_id VARCHAR NOT NULL,
    family VARCHAR NOT NULL,
    metric_name VARCHAR NOT NULL,
    metric_value DOUBLE NOT NULL,
    updated_at TIMESTAMP DEFAULT current_timestamp,
    PRIMARY KEY (project_id, family, metric_name)
);

CREATE TABLE IF NOT EXISTS model_results_candidate (
    project_id VARCHAR NOT NULL,
    family VARCHAR NOT NULL,
    geo VARCHAR NOT NULL,
    time_period DATE NOT NULL,
    component VARCHAR NOT NULL,
    beta_value DOUBLE,
    contribution DOUBLE NOT NULL,
    PRIMARY KEY (project_id, family, geo, time_period, component)
);

CREATE TABLE IF NOT EXISTS model_predictions_candidate (
    project_id VARCHAR NOT NULL,
    family VARCHAR NOT NULL,
    geo VARCHAR NOT NULL,
    time_period DATE NOT NULL,
    actual DOUBLE NOT NULL,
    predicted DOUBLE NOT NULL,
    residual DOUBLE NOT NULL,
    PRIMARY KEY (project_id, family, geo, time_period)
);

CREATE TABLE IF NOT EXISTS model_diagnostics_candidate (
    project_id VARCHAR NOT NULL,
    family VARCHAR NOT NULL,
    metric_name VARCHAR NOT NULL,
    metric_value DOUBLE NOT NULL,
    thresholds VARCHAR NOT NULL,
    status VARCHAR NOT NULL,
    explanation VARCHAR NOT NULL,
    what_it_means VARCHAR NOT NULL,
    PRIMARY KEY (project_id, family, metric_name)
);

CREATE TABLE IF NOT EXISTS roi_results (
    project_id VARCHAR NOT NULL,
    channel_name VARCHAR NOT NULL,
    total_spend DOUBLE NOT NULL,
    total_contribution DOUBLE NOT NULL,
    avg_roi DOUBLE NOT NULL,
    marginal_roi DOUBLE NOT NULL,
    efficiency_ratio DOUBLE NOT NULL,
    status VARCHAR NOT NULL,
    recommendation VARCHAR NOT NULL,
    optimal_spend DOUBLE,
    saturation_pct DOUBLE,
    PRIMARY KEY (project_id, channel_name)
);

CREATE TABLE IF NOT EXISTS beta_priors (
    project_id VARCHAR NOT NULL,
    variable_name VARCHAR NOT NULL,
    prior_value DOUBLE NOT NULL,
    method VARCHAR NOT NULL,
    created_at TIMESTAMP DEFAULT current_timestamp,
    PRIMARY KEY (project_id, variable_name)
);

CREATE TABLE IF NOT EXISTS model_uncertainty (
    project_id VARCHAR NOT NULL,
    feature_name VARCHAR NOT NULL,
    hdi_low DOUBLE NOT NULL,
    hdi_high DOUBLE NOT NULL,
    PRIMARY KEY (project_id, feature_name)
);

CREATE TABLE IF NOT EXISTS training_jobs (
    project_id VARCHAR PRIMARY KEY,
    status VARCHAR NOT NULL,
    current_phase VARCHAR NOT NULL,
    progress DOUBLE NOT NULL,
    message VARCHAR,
    cancel_requested BOOLEAN DEFAULT FALSE,
    started_at TIMESTAMP,
    finished_at TIMESTAMP,
    updated_at TIMESTAMP DEFAULT current_timestamp
);

CREATE TABLE IF NOT EXISTS export_history (
    export_id VARCHAR PRIMARY KEY,
    project_id VARCHAR NOT NULL,
    export_type VARCHAR NOT NULL,
    file_path VARCHAR NOT NULL,
    file_size_mb DOUBLE,
    created_at TIMESTAMP DEFAULT current_timestamp,
    created_by VARCHAR NOT NULL,
    download_count INTEGER DEFAULT 0
);
"""


def initialize_duckdb(db_path: Path) -> None:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = duckdb.connect(str(db_path))
    try:
        initialize_duckdb_connection(conn)
    finally:
        conn.close()


def initialize_duckdb_connection(conn: duckdb.DuckDBPyConnection) -> None:
    conn.execute(DUCKDB_DDL)
