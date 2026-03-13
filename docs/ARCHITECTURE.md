# Arquitectura de la Plataforma MMM

Especificación técnica completa para evolucionar el MVP hacia una plataforma interna de Marketing Mix Modeling hiper-explicable.

---

## 1. Estructura de Carpetas

```
MMM/
├── backend/
│   ├── main.py                          # Entrypoint FastAPI, monta routers
│   ├── config.py                        # Settings (paths DB, JWT secret, CORS)
│   ├── dependencies.py                  # Deps compartidas (get_db, get_current_user)
│   │
│   ├── auth/                            # Dominio: autenticación & usuarios
│   │   ├── __init__.py
│   │   ├── router.py                    # POST /auth/register, /auth/login, /auth/me
│   │   ├── models.py                    # Dataclasses User, Session
│   │   ├── schemas.py                   # Pydantic: RegisterRequest, LoginRequest, TokenResponse
│   │   ├── service.py                   # hash_password, verify_password, create_token, decode_token
│   │   └── sqlite_repo.py              # CRUD directo contra SQLite (sin ORM)
│   │
│   ├── mmm/                             # Dominio: core matemático/analítico
│   │   ├── __init__.py
│   │   ├── router.py                    # Monta sub-routers de cada fase del pipeline
│   │   │
│   │   ├── ingest/                      # Fase 1: Carga y validación de datos
│   │   │   ├── __init__.py
│   │   │   ├── router.py               # POST /mmm/ingest/upload, GET /mmm/ingest/preview
│   │   │   ├── schemas.py              # UploadResponse, PreviewResponse, ColumnMappingRequest
│   │   │   ├── service.py              # parse_csv, detect_columns, validate_panel
│   │   │   └── duckdb_repo.py          # INSERT INTO datasets, queries de preview
│   │   │
│   │   ├── mapping/                     # Fase 2: Mapeo de columnas
│   │   │   ├── __init__.py
│   │   │   ├── router.py               # POST /mmm/mapping/configure
│   │   │   ├── schemas.py              # ColumnMapping, MappingValidationResponse
│   │   │   └── service.py              # auto_detect_roles, validate_mapping, apply_rules
│   │   │
│   │   ├── transform/                   # Fase 3: Adstock + Saturación
│   │   │   ├── __init__.py
│   │   │   ├── router.py               # POST /mmm/transform/run
│   │   │   ├── schemas.py              # TransformConfig, TransformResult
│   │   │   ├── service.py              # apply_adstock, apply_hill_saturation
│   │   │   └── duckdb_repo.py          # Persist transformed data
│   │   │
│   │   ├── optimize/                    # Fase 4: Optimización de hiperparámetros
│   │   │   ├── __init__.py
│   │   │   ├── router.py               # POST /mmm/optimize/run, GET /mmm/optimize/status
│   │   │   ├── schemas.py              # OptimizeConfig, OptimizeResult, TrialSummary
│   │   │   └── service.py              # run_optuna_study, objective_function
│   │   │
│   │   ├── model/                       # Fase 5: Estimación DLM
│   │   │   ├── __init__.py
│   │   │   ├── router.py               # POST /mmm/model/train, GET /mmm/model/status
│   │   │   ├── schemas.py              # TrainConfig, TrainResult, DLMState
│   │   │   ├── service.py              # fit_dlm, compute_betas, compute_contributions
│   │   │   └── priors.py               # ridge_priors, rf_priors, ols_priors
│   │   │
│   │   ├── validate/                    # Fase 6: Validaciones estadísticas y económicas
│   │   │   ├── __init__.py
│   │   │   ├── router.py               # GET /mmm/validate/diagnostics
│   │   │   ├── schemas.py              # DiagnosticsResponse, EconomicConsistency
│   │   │   └── service.py              # calc_rmse, calc_mape, durbin_watson, shapiro_wilk
│   │   │
│   │   ├── roi/                         # Fase 7: Cálculo de ROI
│   │   │   ├── __init__.py
│   │   │   ├── router.py               # GET /mmm/roi/summary
│   │   │   ├── schemas.py              # ROISummary, ChannelROI
│   │   │   └── service.py              # calc_avg_roi, calc_marginal_roi
│   │   │
│   │   ├── report/                      # Fase 8: Súper Reporte
│   │   │   ├── __init__.py
│   │   │   ├── router.py               # GET /mmm/report/full
│   │   │   ├── schemas.py              # SuperReportResponse (JSON completo)
│   │   │   ├── service.py              # assemble_report, generate_narrative
│   │   │   └── export.py               # export_excel, export_json
│   │   │
│   │   └── common/                      # Utilidades compartidas del core
│   │       ├── __init__.py
│   │       ├── duckdb_manager.py        # Singleton DuckDB connection pool por usuario
│   │       ├── fourier.py               # Generación de términos de Fourier
│   │       ├── math_utils.py            # Funciones Hill, Adstock, métricas
│   │       └── sparsity.py              # Detección y manejo de canales intermitentes
│   │
│   ├── db/
│   │   ├── sqlite_init.py              # CREATE TABLE users, sessions (DDL)
│   │   ├── duckdb_init.py              # CREATE SCHEMA por workspace, tablas analíticas
│   │   └── migrations/                  # Scripts incrementales si se necesitan
│   │
│   └── tests/
│       ├── conftest.py
│       ├── test_auth.py
│       ├── test_ingest.py
│       ├── test_transform.py
│       ├── test_optimize.py
│       ├── test_model.py
│       ├── test_validate.py
│       ├── test_roi.py
│       └── test_report.py
│
├── frontend/
│   ├── index.html
│   ├── vite.config.ts
│   ├── tailwind.config.ts
│   ├── tsconfig.json
│   ├── package.json
│   │
│   ├── public/
│   │
│   └── src/
│       ├── main.tsx                     # Entrypoint React
│       ├── App.tsx                      # Router principal + layout
│       │
│       ├── api/                         # Capa de comunicación HTTP
│       │   ├── client.ts               # Axios/fetch wrapper con interceptor JWT
│       │   ├── auth.ts                 # login(), register(), getMe()
│       │   └── mmm.ts                  # upload(), configure(), train(), getReport()...
│       │
│       ├── stores/                      # Estado global (Zustand)
│       │   ├── authStore.ts
│       │   └── pipelineStore.ts        # Estado del flujo paso-a-paso
│       │
│       ├── pages/
│       │   ├── LoginPage.tsx
│       │   ├── DashboardPage.tsx       # Vista general de proyectos del usuario
│       │   ├── pipeline/
│       │   │   ├── UploadStep.tsx       # Paso 1: Carga CSV
│       │   │   ├── MappingStep.tsx      # Paso 2: Mapeo de columnas
│       │   │   ├── ConfigStep.tsx       # Paso 3: Hiperparámetros
│       │   │   ├── TrainStep.tsx        # Paso 4: Entrenamiento + progreso
│       │   │   └── ReportStep.tsx       # Paso 5: Súper Reporte
│       │   └── NotFoundPage.tsx
│       │
│       ├── components/
│       │   ├── layout/
│       │   │   ├── Sidebar.tsx
│       │   │   ├── Stepper.tsx          # Barra de progreso del pipeline
│       │   │   └── PageShell.tsx
│       │   │
│       │   ├── report/                  # Componentes del Súper Reporte
│       │   │   ├── NarrativeSummary.tsx       # Resumen en texto plano
│       │   │   ├── ParameterBreakdown.tsx     # Cards de λ, α, γ por canal
│       │   │   ├── ValidationSemaphore.tsx    # Semáforos RMSE, MAPE, DW
│       │   │   ├── StackedContribution.tsx    # Gráfico stacked area
│       │   │   ├── SaturationCurves.tsx       # Curvas interactivas por canal
│       │   │   ├── DynamicBetasChart.tsx      # Evolución temporal de betas
│       │   │   ├── ROITable.tsx               # Tabla ROI avg vs marginal
│       │   │   └── ExportButtons.tsx          # Descarga Excel/JSON
│       │   │
│       │   └── ui/                      # Primitivas reutilizables (Shadcn-style)
│       │       ├── Button.tsx
│       │       ├── Card.tsx
│       │       ├── Input.tsx
│       │       ├── Select.tsx
│       │       ├── Table.tsx
│       │       ├── Badge.tsx
│       │       ├── Tooltip.tsx
│       │       └── Spinner.tsx
│       │
│       ├── hooks/
│       │   ├── useAuth.ts
│       │   └── usePipeline.ts
│       │
│       └── lib/
│           ├── formatters.ts            # Formateo numérico, moneda, porcentajes
│           └── constants.ts             # Colores de canales, thresholds semáforos
│
├── data/                                # Datasets de prueba
│   └── geo_all_channels.csv
│
├── docs/
│   ├── GUIDE.md
│   ├── GUIDE_DEV_EXECUTABLE.md
│   ├── DATASET_GEO_ALL_CHANNELS_SUMMARY.md
│   └── ARCHITECTURE.md                  # Este documento
│
├── docker/
│   ├── Dockerfile.backend
│   ├── Dockerfile.frontend
│   └── docker-compose.yml
│
├── storage/                             # Runtime (gitignored)
│   ├── mmm_auth.sqlite                  # SQLite: usuarios y sesiones
│   └── workspaces/                      # Un archivo DuckDB por usuario
│       └── {user_id}.duckdb
│
├── duck.py                              # Script de profiling existente
├── pyproject.toml
├── uv.lock
└── .gitignore
```

---

## 2. Esquema de Base de Datos

### 2.1 SQLite — Autenticación y sesiones (`storage/mmm_auth.sqlite`)

Solo gestiona identidad. No toca datos analíticos.

```sql
CREATE TABLE IF NOT EXISTS users (
    id          TEXT PRIMARY KEY,   -- UUID v4
    email       TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,    -- bcrypt
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
    id          TEXT PRIMARY KEY,   -- UUID v4 = jti del JWT
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at  TEXT NOT NULL,
    revoked     INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);
```

### 2.2 DuckDB — Procesamiento analítico (`storage/workspaces/{user_id}.duckdb`)

Cada usuario obtiene su propio archivo DuckDB. Esto da aislamiento total sin complejidad de permisos y permite que cada workspace sea portable (copiar el `.duckdb` basta para migrar).

```sql
-- ========================================================
-- TABLA: projects
-- Un usuario puede tener múltiples proyectos MMM
-- ========================================================
CREATE TABLE IF NOT EXISTS projects (
    project_id    VARCHAR PRIMARY KEY,  -- UUID
    name          VARCHAR NOT NULL,
    description   VARCHAR DEFAULT '',
    target_column VARCHAR,              -- ej. 'conversions'
    date_column   VARCHAR,              -- ej. 'time'
    geo_column    VARCHAR,              -- ej. 'geo'
    granularity   VARCHAR,              -- 'weekly' | 'monthly'
    created_at    TIMESTAMP DEFAULT current_timestamp,
    updated_at    TIMESTAMP DEFAULT current_timestamp
);

-- ========================================================
-- TABLA: raw_data
-- Dataset original cargado por el usuario, tal cual
-- ========================================================
CREATE TABLE IF NOT EXISTS raw_data (
    project_id  VARCHAR NOT NULL REFERENCES projects(project_id),
    row_id      INTEGER NOT NULL,       -- Índice secuencial dentro del proyecto
    data        JSON NOT NULL,          -- Fila completa como JSON
    PRIMARY KEY (project_id, row_id)
);

-- ========================================================
-- TABLA: column_mappings
-- Rol asignado a cada columna del dataset
-- ========================================================
CREATE TABLE IF NOT EXISTS column_mappings (
    project_id   VARCHAR NOT NULL REFERENCES projects(project_id),
    column_name  VARCHAR NOT NULL,
    role         VARCHAR NOT NULL,
    -- Roles válidos:
    --   'ignore'       → column00 y similares
    --   'target'       → conversions
    --   'date'         → time
    --   'geo'          → geo
    --   'activity'     → *_impression (entra al DLM)
    --   'spend'        → *_spend (solo ROI)
    --   'control'      → population, Promo, GQV, Organic_channel0_impression
    --   'competitor'   → Competitor_Sales (restricción β ≤ 0)
    --   'derived'      → revenue_per_conversion
    channel_name VARCHAR,               -- Canal asociado (ej. 'Channel0'), NULL si no aplica
    sign_constraint VARCHAR DEFAULT 'none',
    -- 'positive'  → β ≥ 0 (medios propios)
    -- 'negative'  → β ≤ 0 (competidores)
    -- 'none'      → sin restricción
    PRIMARY KEY (project_id, column_name)
);

-- ========================================================
-- TABLA: panel_data
-- Dataset alineado y normalizado listo para transformación
-- Una fila por (geo, time, canal/variable)
-- ========================================================
CREATE TABLE IF NOT EXISTS panel_data (
    project_id  VARCHAR NOT NULL REFERENCES projects(project_id),
    geo         VARCHAR NOT NULL,
    time_period DATE NOT NULL,
    column_name VARCHAR NOT NULL,
    value       DOUBLE NOT NULL,
    PRIMARY KEY (project_id, geo, time_period, column_name)
);

-- ========================================================
-- TABLA: hyperparameters
-- Parámetros λ, α, γ por canal (resultado de optimización)
-- ========================================================
CREATE TABLE IF NOT EXISTS hyperparameters (
    project_id   VARCHAR NOT NULL REFERENCES projects(project_id),
    channel_name VARCHAR NOT NULL,
    lambda_val   DOUBLE NOT NULL,       -- Adstock decay (0–1)
    alpha_val    DOUBLE NOT NULL,       -- Hill pendiente
    gamma_val    DOUBLE NOT NULL,       -- Hill media saturación
    metric_name  VARCHAR NOT NULL,      -- 'rmse' | 'mape'
    metric_value DOUBLE NOT NULL,       -- Valor de la métrica objetivo
    n_trials     INTEGER NOT NULL,      -- Trials de Optuna ejecutados
    optimized_at TIMESTAMP DEFAULT current_timestamp,
    PRIMARY KEY (project_id, channel_name)
);

-- ========================================================
-- TABLA: transformed_data
-- Datos después de aplicar Adstock + Hill
-- ========================================================
CREATE TABLE IF NOT EXISTS transformed_data (
    project_id   VARCHAR NOT NULL REFERENCES projects(project_id),
    geo          VARCHAR NOT NULL,
    time_period  DATE NOT NULL,
    channel_name VARCHAR NOT NULL,
    raw_activity     DOUBLE NOT NULL,   -- Impresión original
    after_adstock    DOUBLE NOT NULL,   -- Post-adstock
    after_saturation DOUBLE NOT NULL,   -- Post-Hill (valor que entra al DLM)
    PRIMARY KEY (project_id, geo, time_period, channel_name)
);

-- ========================================================
-- TABLA: model_results
-- Salidas del DLM: betas, contribuciones, base
-- ========================================================
CREATE TABLE IF NOT EXISTS model_results (
    project_id   VARCHAR NOT NULL REFERENCES projects(project_id),
    geo          VARCHAR NOT NULL,
    time_period  DATE NOT NULL,
    component    VARCHAR NOT NULL,
    -- 'base', 'seasonality', 'Channel0', ..., 'Competitor_Sales', 'residual'
    beta_value   DOUBLE,                -- β_i,t (NULL para base/seasonality)
    contribution DOUBLE NOT NULL,       -- Contribución absoluta al target
    PRIMARY KEY (project_id, geo, time_period, component)
);

-- ========================================================
-- TABLA: model_diagnostics
-- Métricas de validación del modelo
-- ========================================================
CREATE TABLE IF NOT EXISTS model_diagnostics (
    project_id     VARCHAR NOT NULL REFERENCES projects(project_id),
    metric_name    VARCHAR NOT NULL,    -- 'rmse', 'mape', 'durbin_watson', 'shapiro_wilk'
    metric_value   DOUBLE NOT NULL,
    threshold_low  DOUBLE,              -- Umbral verde/amarillo
    threshold_high DOUBLE,              -- Umbral amarillo/rojo
    status         VARCHAR NOT NULL,    -- 'green', 'yellow', 'red'
    explanation    VARCHAR NOT NULL,    -- Texto legible para el frontend
    computed_at    TIMESTAMP DEFAULT current_timestamp,
    PRIMARY KEY (project_id, metric_name)
);

-- ========================================================
-- TABLA: roi_results
-- ROI promedio y marginal por canal
-- ========================================================
CREATE TABLE IF NOT EXISTS roi_results (
    project_id        VARCHAR NOT NULL REFERENCES projects(project_id),
    channel_name      VARCHAR NOT NULL,
    total_spend       DOUBLE NOT NULL,
    total_contribution DOUBLE NOT NULL,
    avg_roi           DOUBLE NOT NULL,  -- contribution / spend
    marginal_roi      DOUBLE NOT NULL,  -- d(contribution)/d(spend) en punto actual
    optimal_spend     DOUBLE,           -- Punto óptimo estimado
    saturation_pct    DOUBLE,           -- Qué tan saturado está (0–1)
    PRIMARY KEY (project_id, channel_name)
);
```

---

## 3. Contrato de API — Endpoints

### 3.0 Convenciones

- Todos los endpoints bajo `/api/v1/`.
- Autenticación vía header `Authorization: Bearer <jwt>`.
- Respuestas estándar envueltas en `{ "ok": bool, "data": ..., "error": ... }`.
- El `project_id` viaja como path parameter en todos los endpoints MMM.

### 3.1 Autenticación (`/api/v1/auth`)

| Método | Ruta | Descripción | Request Body | Response |
|--------|------|-------------|--------------|----------|
| `POST` | `/auth/register` | Registro de usuario | `RegisterRequest` | `TokenResponse` |
| `POST` | `/auth/login` | Inicio de sesión | `LoginRequest` | `TokenResponse` |
| `GET` | `/auth/me` | Info del usuario actual | — | `UserInfo` |
| `POST` | `/auth/logout` | Revocar sesión | — | `{ ok: true }` |

```json
// POST /auth/register  — Request
{
  "email": "analista@empresa.com",
  "display_name": "María García",
  "password": "s3cur3_p4ss"
}

// POST /auth/login  — Request
{
  "email": "analista@empresa.com",
  "password": "s3cur3_p4ss"
}

// Ambos devuelven → TokenResponse
{
  "ok": true,
  "data": {
    "access_token": "eyJhbGciOi...",
    "token_type": "bearer",
    "expires_in": 86400,
    "user": {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "email": "analista@empresa.com",
      "display_name": "María García"
    }
  }
}
```

### 3.2 Proyectos (`/api/v1/projects`)

| Método | Ruta | Descripción |
|--------|------|-------------|
| `POST` | `/projects` | Crear proyecto nuevo |
| `GET` | `/projects` | Listar proyectos del usuario |
| `GET` | `/projects/{project_id}` | Detalle de un proyecto |
| `DELETE` | `/projects/{project_id}` | Eliminar proyecto y datos |

### 3.3 Pipeline MMM (`/api/v1/projects/{project_id}/...`)

#### Fase 1 — Ingesta

| Método | Ruta | Descripción |
|--------|------|-------------|
| `POST` | `/{project_id}/ingest/upload` | Subir CSV (multipart) |
| `GET` | `/{project_id}/ingest/preview` | Preview primeras N filas + schema |
| `GET` | `/{project_id}/ingest/quality` | Reporte de calidad (nulos, negativos, sparsity) |

```json
// GET /{project_id}/ingest/preview — Response
{
  "ok": true,
  "data": {
    "row_count": 6240,
    "column_count": 20,
    "columns": [
      { "name": "column00", "dtype": "BIGINT", "sample_values": [0, 1, 2] },
      { "name": "geo", "dtype": "VARCHAR", "sample_values": ["Geo0", "Geo1"] },
      { "name": "time", "dtype": "DATE", "sample_values": ["2021-01-25", "2021-02-01"] },
      { "name": "Channel0_impression", "dtype": "DOUBLE", "sample_values": [120345.0, 0.0] }
    ],
    "preview_rows": [
      { "column00": 0, "geo": "Geo0", "time": "2021-01-25", "Channel0_impression": 120345.0 }
    ],
    "auto_detected": {
      "date_column": "time",
      "geo_column": "geo",
      "target_candidates": ["conversions"],
      "granularity": "weekly",
      "ignore_candidates": ["column00"]
    }
  }
}
```

#### Fase 2 — Mapeo de Columnas

| Método | Ruta | Descripción |
|--------|------|-------------|
| `POST` | `/{project_id}/mapping/configure` | Guardar mapeo de columnas |
| `GET` | `/{project_id}/mapping/current` | Mapeo actual |
| `POST` | `/{project_id}/mapping/validate` | Validar mapeo antes de continuar |

```json
// POST /{project_id}/mapping/configure — Request
{
  "target_column": "conversions",
  "date_column": "time",
  "geo_column": "geo",
  "columns": [
    { "name": "column00", "role": "ignore" },
    { "name": "Channel0_impression", "role": "activity", "channel": "Channel0" },
    { "name": "Channel0_spend", "role": "spend", "channel": "Channel0" },
    { "name": "Channel1_impression", "role": "activity", "channel": "Channel1" },
    { "name": "Channel1_spend", "role": "spend", "channel": "Channel1" },
    { "name": "Channel2_impression", "role": "activity", "channel": "Channel2" },
    { "name": "Channel2_spend", "role": "spend", "channel": "Channel2" },
    { "name": "Channel3_impression", "role": "activity", "channel": "Channel3" },
    { "name": "Channel3_spend", "role": "spend", "channel": "Channel3" },
    { "name": "Channel4_impression", "role": "activity", "channel": "Channel4" },
    { "name": "Channel4_spend", "role": "spend", "channel": "Channel4" },
    { "name": "Competitor_Sales", "role": "competitor", "sign_constraint": "negative" },
    { "name": "population", "role": "control" },
    { "name": "GQV", "role": "control" },
    { "name": "Promo", "role": "control" },
    { "name": "Organic_channel0_impression", "role": "control" },
    { "name": "revenue_per_conversion", "role": "derived" }
  ]
}
```

#### Fase 3 — Configuración e Hiperparámetros

| Método | Ruta | Descripción |
|--------|------|-------------|
| `POST` | `/{project_id}/config/hyperparams` | Guardar config del modelo |
| `GET` | `/{project_id}/config/hyperparams` | Config actual |

```json
// POST /{project_id}/config/hyperparams — Request
{
  "seasonality": {
    "enabled": true,
    "frequency": 52,
    "fourier_degree": 3
  },
  "train_test_split": 0.8,
  "optimization_metric": "rmse",
  "optimization_trials": 200,
  "channels": {
    "Channel0": {
      "lambda_range": [0.30, 0.60],
      "alpha_range": [0.5, 3.0],
      "gamma_range": [0.1, 1.0]
    },
    "Channel1": {
      "lambda_range": [0.30, 0.60],
      "alpha_range": [0.5, 3.0],
      "gamma_range": [0.1, 1.0]
    },
    "Channel2": {
      "lambda_range": [0.30, 0.60],
      "alpha_range": [0.5, 3.0],
      "gamma_range": [0.1, 1.0],
      "sparse_handling": "zero_fill"
    },
    "Channel3": {
      "lambda_range": [0.60, 0.90],
      "alpha_range": [0.5, 3.0],
      "gamma_range": [0.1, 1.0]
    },
    "Channel4": {
      "lambda_range": [0.45, 0.80],
      "alpha_range": [0.5, 3.0],
      "gamma_range": [0.1, 1.0]
    }
  },
  "controls": {
    "population": { "type": "structural" },
    "Competitor_Sales": { "sign_constraint": "negative" },
    "GQV": { "sign_constraint": "none" },
    "Promo": { "sign_constraint": "positive" },
    "Organic_channel0_impression": { "sign_constraint": "positive" }
  },
  "autoregressive_lag": false
}
```

#### Fase 4 — Entrenamiento (Optimización + DLM)

| Método | Ruta | Descripción |
|--------|------|-------------|
| `POST` | `/{project_id}/train/run` | Lanzar pipeline completo (async) |
| `GET` | `/{project_id}/train/status` | Estado del entrenamiento (polling) |
| `POST` | `/{project_id}/train/cancel` | Cancelar entrenamiento en curso |

```json
// GET /{project_id}/train/status — Response (en progreso)
{
  "ok": true,
  "data": {
    "status": "running",
    "current_phase": "optimization",
    "progress": {
      "trials_completed": 87,
      "trials_total": 200,
      "best_metric_so_far": 0.0423,
      "elapsed_seconds": 34
    }
  }
}

// GET /{project_id}/train/status — Response (completado)
{
  "ok": true,
  "data": {
    "status": "completed",
    "current_phase": "done",
    "progress": {
      "trials_completed": 200,
      "trials_total": 200,
      "best_metric_so_far": 0.0312,
      "elapsed_seconds": 78
    },
    "summary": {
      "optimized_channels": 5,
      "model_metric": { "name": "rmse", "value": 0.0312 }
    }
  }
}
```

#### Fase 5 — Súper Reporte

| Método | Ruta | Descripción |
|--------|------|-------------|
| `GET` | `/{project_id}/report/full` | Reporte completo (JSON) |
| `GET` | `/{project_id}/report/narrative` | Solo narrativa textual |
| `GET` | `/{project_id}/report/export/excel` | Descargar Excel |
| `GET` | `/{project_id}/report/export/json` | Descargar JSON reproducible |
| `GET` | `/{project_id}/report/export/params` | Descargar parámetros (reimportable) |

---

## 4. Diseño del JSON del Súper Reporte

`GET /api/v1/projects/{project_id}/report/full`

Este es el contrato central de la plataforma. Un solo endpoint devuelve toda la información necesaria para que el frontend renderice el dashboard exhaustivo sin necesidad de llamadas adicionales.

```json
{
  "ok": true,
  "data": {
    "project": {
      "id": "a1b2c3d4-...",
      "name": "MMM Q1-2024 LATAM",
      "target": "conversions",
      "granularity": "weekly",
      "date_range": { "start": "2021-01-25", "end": "2024-01-15" },
      "geo_count": 40,
      "period_count": 156
    },

    "narrative": {
      "summary": "El modelo explica el 94.3% de la variación en conversiones. Channel3 es el canal más eficiente con un ROI promedio de 4.82 y aún tiene margen de crecimiento antes de saturarse. Channel0 muestra señales claras de saturación: su ROI marginal (1.12) es significativamente menor que su ROI promedio (3.45), lo que indica que incrementar inversión en este canal tiene rendimientos decrecientes. Se recomienda reasignar entre 15-20% del presupuesto de Channel0 hacia Channel3 y Channel4.",
      "top_performer": {
        "channel": "Channel3",
        "reason": "Mayor ROI promedio (4.82) y margen de crecimiento disponible (saturación al 58%)"
      },
      "saturated_channel": {
        "channel": "Channel0",
        "reason": "ROI marginal (1.12) es 67% menor que el promedio (3.45), indicando rendimientos fuertemente decrecientes"
      },
      "opportunity": {
        "action": "Reasignar presupuesto de Channel0 a Channel3/Channel4",
        "estimated_uplift_pct": 12.5,
        "confidence": "medium"
      },
      "sparse_warning": {
        "channel": "Channel2",
        "zero_pct": 64.3,
        "note": "Channel2 tiene actividad en solo 35.7% de las semanas. Las estimaciones para este canal tienen mayor incertidumbre."
      }
    },

    "parameters": {
      "channels": [
        {
          "channel": "Channel0",
          "lambda": {
            "value": 0.52,
            "label": "Retención de memoria del anuncio",
            "interpretation": "El 52% del efecto de una impresión persiste a la semana siguiente. Después de 3 semanas, queda un 14% del efecto original. Esto es típico de canales digitales de display/search."
          },
          "alpha": {
            "value": 2.1,
            "label": "Velocidad de saturación",
            "interpretation": "La curva de respuesta sube rápido al principio y se aplana pronto. Channel0 alcanza rendimientos decrecientes relativamente rápido."
          },
          "gamma": {
            "value": 0.45,
            "label": "Punto de media saturación",
            "interpretation": "Al 45% de la presión máxima observada, el canal ya produce la mitad de su efecto máximo posible. Actualmente opera por encima de este punto."
          },
          "saturation_analysis": {
            "current_spend_level_normalized": 0.72,
            "half_saturation_point_normalized": 0.45,
            "marginal_return_at_current": 0.34,
            "status": "saturated",
            "status_label": "Saturado",
            "recommendation": "Reducir inversión un 15-20%. Cada peso adicional genera solo 0.34 de retorno vs. 1.0 en el punto óptimo."
          }
        },
        {
          "channel": "Channel1",
          "lambda": {
            "value": 0.38,
            "label": "Retención de memoria del anuncio",
            "interpretation": "Efecto de corta duración: el 62% del impacto desaparece en una semana. Requiere presencia constante para mantener efecto."
          },
          "alpha": {
            "value": 1.4,
            "label": "Velocidad de saturación",
            "interpretation": "Respuesta gradual, sin saltos bruscos. El canal escala de forma relativamente lineal."
          },
          "gamma": {
            "value": 0.61,
            "label": "Punto de media saturación",
            "interpretation": "Aún no alcanza su punto medio de saturación, con espacio para crecer."
          },
          "saturation_analysis": {
            "current_spend_level_normalized": 0.48,
            "half_saturation_point_normalized": 0.61,
            "marginal_return_at_current": 0.72,
            "status": "efficient",
            "status_label": "Eficiente",
            "recommendation": "Mantener o incrementar moderadamente."
          }
        },
        {
          "channel": "Channel2",
          "lambda": {
            "value": 0.41,
            "label": "Retención de memoria del anuncio",
            "interpretation": "Retención moderada-baja. Nota: este canal tiene 64.3% de semanas inactivas, lo que añade incertidumbre a la estimación."
          },
          "alpha": {
            "value": 1.8,
            "label": "Velocidad de saturación",
            "interpretation": "Saturación moderada."
          },
          "gamma": {
            "value": 0.55,
            "label": "Punto de media saturación",
            "interpretation": "Dado que opera de forma intermitente, el punto de saturación es difícil de interpretar de forma aislada."
          },
          "saturation_analysis": {
            "current_spend_level_normalized": 0.25,
            "half_saturation_point_normalized": 0.55,
            "marginal_return_at_current": 0.85,
            "status": "underinvested",
            "status_label": "Sub-invertido (intermitente)",
            "recommendation": "Potencial para crecer si se activa de forma más constante, pero la alta intermitencia limita la confianza en esta estimación."
          }
        },
        {
          "channel": "Channel3",
          "lambda": {
            "value": 0.78,
            "label": "Retención de memoria del anuncio",
            "interpretation": "Alta persistencia: el 78% del efecto se mantiene semana a semana. El efecto acumulado es significativo. Típico de canales de video u offline."
          },
          "alpha": {
            "value": 1.6,
            "label": "Velocidad de saturación",
            "interpretation": "Respuesta gradual con espacio de crecimiento."
          },
          "gamma": {
            "value": 0.68,
            "label": "Punto de media saturación",
            "interpretation": "Aún opera por debajo de su punto medio de saturación, con amplio margen de crecimiento."
          },
          "saturation_analysis": {
            "current_spend_level_normalized": 0.58,
            "half_saturation_point_normalized": 0.68,
            "marginal_return_at_current": 0.71,
            "status": "efficient",
            "status_label": "Eficiente",
            "recommendation": "Canal prioritario para incremento de inversión. Receptor ideal del presupuesto reasignado de canales saturados."
          }
        },
        {
          "channel": "Channel4",
          "lambda": {
            "value": 0.65,
            "label": "Retención de memoria del anuncio",
            "interpretation": "Buena persistencia: el efecto se mantiene durante varias semanas."
          },
          "alpha": {
            "value": 1.9,
            "label": "Velocidad de saturación",
            "interpretation": "Moderada velocidad de saturación."
          },
          "gamma": {
            "value": 0.52,
            "label": "Punto de media saturación",
            "interpretation": "Cerca de su punto de media saturación, pero con retorno marginal aún aceptable."
          },
          "saturation_analysis": {
            "current_spend_level_normalized": 0.55,
            "half_saturation_point_normalized": 0.52,
            "marginal_return_at_current": 0.58,
            "status": "approaching_saturation",
            "status_label": "Acercándose a saturación",
            "recommendation": "Incrementos moderados aún son rentables, pero monitorear de cerca."
          }
        }
      ]
    },

    "validations": {
      "diagnostics": [
        {
          "metric": "rmse",
          "value": 284521.3,
          "normalized_value": 0.031,
          "status": "green",
          "thresholds": { "green_max": 0.05, "yellow_max": 0.10 },
          "label": "Error cuadrático medio (RMSE)",
          "explanation": "El error promedio del modelo es del 3.1% respecto al rango del target. Indica un ajuste excelente.",
          "what_it_means": "Mide qué tan lejos están las predicciones del modelo de los valores reales. Menor es mejor."
        },
        {
          "metric": "mape",
          "value": 4.23,
          "status": "green",
          "thresholds": { "green_max": 5.0, "yellow_max": 10.0 },
          "label": "Error porcentual absoluto medio (MAPE)",
          "explanation": "En promedio, las predicciones del modelo difieren 4.23% de los valores reales. Aceptable para MMM.",
          "what_it_means": "Porcentaje promedio de error en cada predicción. Menor al 5% se considera bueno."
        },
        {
          "metric": "durbin_watson",
          "value": 1.87,
          "status": "green",
          "thresholds": { "green_min": 1.5, "green_max": 2.5, "yellow_min": 1.0, "yellow_max": 3.0 },
          "label": "Test de Durbin-Watson (autocorrelación)",
          "explanation": "Valor de 1.87, cercano al ideal de 2.0. No hay evidencia significativa de autocorrelación en los residuos.",
          "what_it_means": "Verifica que los errores del modelo sean independientes entre sí. Si no lo son, los coeficientes podrían ser poco confiables. Valores cercanos a 2.0 son ideales."
        },
        {
          "metric": "shapiro_wilk",
          "value": 0.982,
          "p_value": 0.074,
          "status": "yellow",
          "thresholds": { "green_min_p": 0.10, "yellow_min_p": 0.01 },
          "label": "Test de Shapiro-Wilk (normalidad de residuos)",
          "explanation": "El p-valor de 0.074 está en zona amarilla. Los residuos se aproximan a una distribución normal pero no de forma perfecta. Esto es común en datos de marketing y no invalida el modelo.",
          "what_it_means": "Verifica si los errores del modelo siguen una campana de Gauss. Si no, los intervalos de confianza pueden ser menos precisos."
        }
      ],
      "economic_consistency": {
        "summary": "4 de 5 canales de medios tienen contribuciones consistentemente positivas. Competitor_Sales tiene efecto negativo como se esperaba.",
        "channels": [
          { "channel": "Channel0", "positive_periods": 148, "negative_periods": 8, "total_periods": 156, "status": "green" },
          { "channel": "Channel1", "positive_periods": 145, "negative_periods": 11, "total_periods": 156, "status": "green" },
          { "channel": "Channel2", "positive_periods": 52, "negative_periods": 4, "total_periods": 56, "status": "yellow", "note": "Solo 56 periodos activos de 156" },
          { "channel": "Channel3", "positive_periods": 151, "negative_periods": 1, "total_periods": 152, "status": "green" },
          { "channel": "Channel4", "positive_periods": 130, "negative_periods": 6, "total_periods": 136, "status": "green" },
          { "channel": "Competitor_Sales", "positive_periods": 12, "negative_periods": 144, "total_periods": 156, "status": "green", "note": "Esperado negativo (competidor)" }
        ]
      },
      "stability": {
        "base_coefficient_of_variation": 0.08,
        "base_status": "green",
        "base_explanation": "La base del modelo varía solo un 8% a lo largo del tiempo. Esto indica una base estructural estable.",
        "beta_stability": [
          { "channel": "Channel0", "cv": 0.15, "status": "green", "trend": "stable" },
          { "channel": "Channel1", "cv": 0.22, "status": "green", "trend": "stable" },
          { "channel": "Channel2", "cv": 0.45, "status": "yellow", "trend": "volatile" },
          { "channel": "Channel3", "cv": 0.12, "status": "green", "trend": "slight_increase" },
          { "channel": "Channel4", "cv": 0.18, "status": "green", "trend": "stable" }
        ]
      }
    },

    "contributions": {
      "summary": {
        "total_target": 65930714113,
        "base_contribution": 32965357056,
        "base_pct": 50.0,
        "media_contribution": 26372285645,
        "media_pct": 40.0,
        "seasonality_contribution": 3296535705,
        "seasonality_pct": 5.0,
        "controls_contribution": 3296535707,
        "controls_pct": 5.0
      },
      "by_channel": [
        { "channel": "Channel3", "contribution": 9890142617, "pct": 15.0, "rank": 1 },
        { "channel": "Channel0", "contribution": 6593071411, "pct": 10.0, "rank": 2 },
        { "channel": "Channel4", "contribution": 5274628493, "pct": 8.0, "rank": 3 },
        { "channel": "Channel1", "contribution": 3296535706, "pct": 5.0, "rank": 4 },
        { "channel": "Channel2", "contribution": 1317907418, "pct": 2.0, "rank": 5 }
      ],
      "time_series": [
        {
          "time_period": "2021-01-25",
          "actual": 422000000,
          "predicted": 418500000,
          "base": 211000000,
          "seasonality": 21100000,
          "Channel0": 42200000,
          "Channel1": 21100000,
          "Channel2": 8440000,
          "Channel3": 63300000,
          "Channel4": 33760000,
          "controls": 17600000
        }
      ]
    },

    "dynamic_betas": {
      "time_periods": ["2021-01-25", "2021-02-01", "2021-02-08"],
      "channels": {
        "Channel0": [0.045, 0.044, 0.046],
        "Channel1": [0.032, 0.033, 0.031],
        "Channel2": [0.028, 0.000, 0.000],
        "Channel3": [0.058, 0.059, 0.060],
        "Channel4": [0.041, 0.040, 0.042]
      }
    },

    "saturation_curves": [
      {
        "channel": "Channel0",
        "curve_points": [
          { "spend_normalized": 0.0, "response_normalized": 0.0 },
          { "spend_normalized": 0.1, "response_normalized": 0.18 },
          { "spend_normalized": 0.2, "response_normalized": 0.35 },
          { "spend_normalized": 0.3, "response_normalized": 0.50 },
          { "spend_normalized": 0.4, "response_normalized": 0.62 },
          { "spend_normalized": 0.5, "response_normalized": 0.72 },
          { "spend_normalized": 0.6, "response_normalized": 0.80 },
          { "spend_normalized": 0.7, "response_normalized": 0.86 },
          { "spend_normalized": 0.8, "response_normalized": 0.90 },
          { "spend_normalized": 0.9, "response_normalized": 0.93 },
          { "spend_normalized": 1.0, "response_normalized": 0.95 }
        ],
        "current_operating_point": { "spend_normalized": 0.72, "response_normalized": 0.86 },
        "optimal_operating_point": { "spend_normalized": 0.45, "response_normalized": 0.65 },
        "half_saturation_point": { "spend_normalized": 0.30, "response_normalized": 0.50 }
      }
    ],

    "roi": {
      "summary_table": [
        {
          "channel": "Channel0",
          "total_spend": 40501713,
          "total_contribution": 6593071411,
          "avg_roi": 162.79,
          "marginal_roi": 54.93,
          "efficiency_ratio": 0.34,
          "efficiency_label": "ROI marginal es 34% del promedio → rendimientos decrecientes fuertes",
          "status": "yellow"
        },
        {
          "channel": "Channel1",
          "total_spend": 31320298,
          "total_contribution": 3296535706,
          "avg_roi": 105.25,
          "marginal_roi": 75.78,
          "efficiency_ratio": 0.72,
          "efficiency_label": "ROI marginal es 72% del promedio → eficiencia aceptable",
          "status": "green"
        },
        {
          "channel": "Channel2",
          "total_spend": 12079349,
          "total_contribution": 1317907418,
          "avg_roi": 109.10,
          "marginal_roi": 92.74,
          "efficiency_ratio": 0.85,
          "efficiency_label": "ROI marginal cercano al promedio → potencial de crecimiento (cautela por sparsity)",
          "status": "green"
        },
        {
          "channel": "Channel3",
          "total_spend": 87860358,
          "total_contribution": 9890142617,
          "avg_roi": 112.56,
          "marginal_roi": 79.92,
          "efficiency_ratio": 0.71,
          "efficiency_label": "ROI marginal es 71% del promedio → canal eficiente con margen",
          "status": "green"
        },
        {
          "channel": "Channel4",
          "total_spend": 47730683,
          "total_contribution": 5274628493,
          "avg_roi": 110.50,
          "marginal_roi": 64.09,
          "efficiency_ratio": 0.58,
          "efficiency_label": "ROI marginal es 58% del promedio → acercándose a saturación",
          "status": "yellow"
        }
      ],
      "interpretation": "El ratio ROI marginal / ROI promedio indica qué tan lejos está cada canal de su punto de saturación. Un ratio cercano a 1.0 significa que cada peso adicional rinde casi lo mismo que el promedio histórico. Un ratio bajo (< 0.5) indica que el canal ya está saturado."
    },

    "metadata": {
      "model_version": "dlm_v1",
      "trained_at": "2024-03-15T14:32:00Z",
      "optimization_trials": 200,
      "train_test_split": 0.8,
      "seasonality": {
        "enabled": true,
        "frequency": 52,
        "fourier_degree": 3
      },
      "processing_rules_applied": [
        "column00 excluido automáticamente (identificador técnico)",
        "Solo variables *_impression usadas para DLM (actividad)",
        "Variables *_spend reservadas exclusivamente para cálculo de ROI",
        "population incluida como control estructural por geo",
        "Competitor_Sales restringida a impacto negativo (β ≤ 0)",
        "Channel2 procesado con manejo de sparsity (64.3% de ceros)"
      ]
    }
  }
}
```

---

## 5. Reglas Duras de Procesamiento

Estas reglas se codifican en el backend y se aplican automáticamente, sin intervención del usuario.

### 5.1 Regla: Ignorar `column00`

- **Cuándo**: Al detectar columnas en la ingesta.
- **Cómo**: Si una columna es de tipo entero secuencial (0, 1, 2, ... N-1) y su nombre empieza con `column` o es un índice genérico, asignar automáticamente `role = 'ignore'`.
- **Dónde**: `backend/mmm/mapping/service.py → auto_detect_roles()`

### 5.2 Regla: Separación actividad/inversión

- **Cuándo**: Durante el mapeo de columnas y la configuración del pipeline.
- **Cómo**:
  - Columnas `*_impression` → `role = 'activity'` → entran al DLM como variables explicativas.
  - Columnas `*_spend` → `role = 'spend'` → NO entran al DLM. Solo se usan en `roi/service.py` para calcular `ROI = contribución / spend`.
- **Justificación**: La razón `spend/impression` es casi constante por canal (ver dataset summary), por lo que incluir ambas generaría multicolinealidad.
- **Dónde**: `backend/mmm/mapping/service.py → validate_mapping()` rechaza configuraciones donde spend y actividad del mismo canal entren juntos al modelo.

### 5.3 Regla: Manejo de sparsity

- **Cuándo**: En transformación y entrenamiento.
- **Cómo**:
  - Calcular `zero_pct` por canal.
  - Si `zero_pct > 50%`, marcar el canal como `sparse` y:
    - Aplicar adstock con `Adstock_t = 0` cuando hay periodos largos de ceros consecutivos (evitar "memory leak" del adstock).
    - En el Súper Reporte, incluir un warning explícito sobre la menor confianza en las estimaciones de ese canal.
  - Si `zero_pct > 80%`, sugerir excluir el canal y pedir confirmación al usuario.
- **Dónde**: `backend/mmm/common/sparsity.py`

### 5.4 Regla: `population` como control estructural

- **Cuándo**: En el DLM.
- **Cómo**: `population` entra como variable de control sin transformación de adstock ni saturación. Como es constante dentro de cada geo, funciona como intercepto geográfico (proxy de tamaño de mercado).
- **Dónde**: `backend/mmm/model/service.py → fit_dlm()`

### 5.5 Regla: `Competitor_Sales` con restricción de signo

- **Cuándo**: En el DLM.
- **Cómo**: Forzar `β_competitor ≤ 0` mediante restricción en la estimación. Si la estimación no restringida da `β > 0`, fijar en 0 y loguear un warning.
- **Dónde**: `backend/mmm/model/service.py → fit_dlm()`, implementado como constraint en la regresión.

---

## 6. Flujo Frontend Paso a Paso

```
┌──────────────┐     ┌──────────────┐     ┌──────────────┐     ┌──────────────┐     ┌──────────────┐
│   1. UPLOAD  │────▸│  2. MAPPING  │────▸│  3. CONFIG   │────▸│  4. TRAIN    │────▸│  5. REPORT   │
│              │     │              │     │              │     │              │     │              │
│  Drag & drop │     │ Auto-detect  │     │ Rangos λ,α,γ │     │ Barra de    │     │ Súper        │
│  CSV         │     │ + ajuste     │     │ Estacional.  │     │ progreso     │     │ Reporte      │
│  Preview     │     │ manual       │     │ Train/test   │     │ Logs live    │     │ Dashboard    │
│  Quality     │     │ Validación   │     │ Métricas     │     │ Cancel       │     │ Export       │
└──────────────┘     └──────────────┘     └──────────────┘     └──────────────┘     └──────────────┘
```

### Paso 1 — Upload
- Drag & drop o file picker para CSV.
- Preview automático: primeras 20 filas + tipos inferidos.
- Reporte de calidad: nulos, negativos, panel completeness.

### Paso 2 — Mapping
- El backend sugiere roles automáticos (target, date, geo, activity, spend, control, competitor, ignore).
- El usuario puede aceptar o ajustar vía dropdowns.
- Validación en tiempo real: el botón "Continuar" se desbloquea solo cuando el mapeo es válido.

### Paso 3 — Config
- Sliders para rangos de `λ`, `α`, `γ` por canal (con valores default por tipo de canal).
- Toggle de estacionalidad + selector de frecuencia y grado Fourier.
- Selector de split train/test.
- Selector de métrica objetivo (RMSE/MAPE).
- Card de resumen: "Vas a entrenar 5 canales con 200 trials de optimización sobre 156 semanas en 40 geos."

### Paso 4 — Train
- Botón "Entrenar modelo" que lanza `POST /train/run`.
- Barra de progreso con polling cada 2s a `GET /train/status`.
- Log en tiempo real mostrando fase actual y mejor métrica.
- Botón de cancelar.

### Paso 5 — Report
- Consume `GET /report/full` y renderiza las secciones:
  1. `NarrativeSummary` — texto generado, tarjetas de top performer, saturado y oportunidad.
  2. `ValidationSemaphore` — cuatro métricas con semáforo + explicaciones colapsables.
  3. `StackedContribution` — gráfico de área apilada temporal.
  4. `ParameterBreakdown` — cards por canal con λ, α, γ y sus interpretaciones.
  5. `SaturationCurves` — gráficos interactivos con marcadores (actual vs. óptimo vs. half-sat).
  6. `DynamicBetasChart` — line chart multi-serie temporal.
  7. `ROITable` — tabla comparativa con colores por status.
  8. `ExportButtons` — Excel, JSON, parámetros.

---

## 7. Stack Tecnológico Detallado

### Backend
| Componente | Librería | Justificación |
|---|---|---|
| Framework | FastAPI | Async, tipado, OpenAPI automático |
| Validación | Pydantic v2 | Integrada con FastAPI |
| DB Analítica | DuckDB | Columnar, zero-config, ideal para OLAP |
| DB Auth | SQLite (stdlib) | `sqlite3` de Python, sin dependencias extra |
| JWT | PyJWT | Ligero, sin framework auth pesado |
| Password hash | bcrypt | Estándar industria |
| Optimización | Optuna | Hyperparameter tuning robusto |
| Modelado | NumPy + SciPy | DLM custom, sin frameworks pesados de ML |
| Priors | scikit-learn | Ridge/OLS para beta priors iniciales |
| Export | openpyxl | Generación de Excel |
| Entorno | uv | Gestor de dependencias y virtualenv |

### Frontend
| Componente | Librería | Justificación |
|---|---|---|
| Framework | React 18+ | Ecosistema, componentes |
| Build | Vite | Rápido, HMR |
| Estilo | Tailwind CSS | Utilitario, rápido de iterar |
| Componentes | Shadcn/ui | Headless, personalizable, no opinionated |
| Gráficas | Recharts | React-native, declarativo, stacked areas |
| Estado | Zustand | Mínimo, sin boilerplate |
| HTTP | Axios | Interceptores para JWT |
| Tipos | TypeScript | Seguridad en tipos para JSONs complejos |

---

## 8. Docker

```yaml
# docker/docker-compose.yml
services:
  backend:
    build:
      context: ..
      dockerfile: docker/Dockerfile.backend
    ports:
      - "8000:8000"
    volumes:
      - ../storage:/app/storage
    environment:
      - JWT_SECRET=change-me-in-production
      - SQLITE_PATH=/app/storage/mmm_auth.sqlite
      - DUCKDB_WORKSPACE_DIR=/app/storage/workspaces

  frontend:
    build:
      context: ../frontend
      dockerfile: ../docker/Dockerfile.frontend
    ports:
      - "5173:80"
    depends_on:
      - backend
```
