# Cursor Rules - MMM Project

This document lists all the Cursor rules created for the Marketing Mix Model (MMM) project.

## Created Rules (13 total)

### 1. **mmm-project-overview.mdc** (Always applies)
   - **Purpose**: High-level project overview, goals, and tech stack
   - **Scope**: Always active in every conversation
   - **Content**: Project objectives, core capabilities, key components (Adstock, Saturation, DLM), validation requirements

### 2. **backend-architecture.mdc**
   - **Applies to**: `backend/**/*.py`
   - **Purpose**: Backend folder structure and organization patterns
   - **Content**: Domain organization (auth, mmm phases), API conventions, use of `uv` for Python

### 3. **data-processing-rules.mdc**
   - **Applies to**: `backend/mmm/**/*.py`
   - **Purpose**: Hard rules for data ingestion and transformation
   - **Content**: 
     - Auto-ignore `column00`
     - Activity vs Spend separation
     - Sparsity handling
     - Population as structural control
     - Competitor sales constraints
     - Date parsing and rollup rules

### 4. **adstock-saturation-formulas.mdc**
   - **Applies to**: `backend/mmm/**/*.py`
   - **Purpose**: Mathematical formulas and implementation details
   - **Content**: Adstock formula with λ ranges by channel type, Hill saturation formula with α and γ parameters

### 5. **dlm-model-spec.mdc**
   - **Applies to**: `backend/mmm/model/**/*.py`
   - **Purpose**: Dynamic Linear Model specification
   - **Content**: Model equation, components (base, dynamic betas, seasonality, controls), beta prior initialization, discount factors

### 6. **database-schema.mdc**
   - **Applies to**: `backend/db/**/*.py`
   - **Purpose**: Database architecture and schema
   - **Content**: 
     - Two-database strategy (SQLite for auth, DuckDB for analytics)
     - Complete table schemas for both databases
     - Query patterns and best practices

### 7. **validation-metrics.mdc**
   - **Applies to**: `backend/mmm/validate/**/*.py`
   - **Purpose**: Statistical and economic validation requirements
   - **Content**: 
     - RMSE, MAPE formulas and thresholds
     - Durbin-Watson test for autocorrelation
     - Shapiro-Wilk test for normality
     - Economic consistency checks
     - Stability checks for base and betas

### 8. **frontend-structure.mdc**
   - **Applies to**: `frontend/**/*.{ts,tsx}`
   - **Purpose**: React/TypeScript frontend patterns
   - **Content**: 
     - Folder organization
     - Component patterns (functional components, custom hooks)
     - Type-safe API calls
     - State management (Zustand, React Query)
     - Styling with Tailwind CSS

### 9. **api-endpoints.mdc**
   - **Applies to**: `backend/**/*router*.py`
   - **Purpose**: API endpoint conventions and contracts
   - **Content**: 
     - Complete endpoint listing for all phases
     - Response format standards
     - Authentication patterns
     - Async operation handling

### 10. **super-report-spec.mdc**
   - **Applies to**: `backend/mmm/report/**/*.py`
   - **Purpose**: Super Report JSON structure
   - **Content**: 
     - Complete JSON schema for the report endpoint
     - Requirements for narrative, parameters, validations, contributions, ROI
     - Human-readable interpretation requirements

### 11. **visualizations-roi.mdc**
   - **Applies to**: `backend/mmm/{report,roi}/**/*.py`
   - **Purpose**: Visualization requirements and ROI calculation
   - **Content**:
     - 3 visualizaciones obligatorias: descomposición stacked, betas dinámicas, curvas de saturación
     - ROI promedio y marginal: fórmulas y código
     - Efficiency ratio y status mapping
     - Tablas de validación (consistencia económica, diagnósticos estadísticos)
     - Requisitos de exportación (Excel, PNG, JSON)

### 12. **export-reproducibility.mdc**
   - **Applies to**: `backend/mmm/{report,export}/**/*.py`
   - **Purpose**: Complete export and reproducibility workflow
   - **Content**:
     - Export/load transformed data (JSON format con validación)
     - Export/load estimated parameters (hyperparameters + config completo)
     - Excel export detallado (8 sheets: summary, contributions, betas, saturation, ROI, hyperparameters, economic consistency, model config)
     - Workflow completo de reproducibilidad (export → import → verify)
     - File storage structure y export history table

### 13. **data-requirements.mdc**
   - **Applies to**: `backend/mmm/{ingest,mapping}/**/*.py`
   - **Purpose**: Input data structure requirements and validation
   - **Content**:
     - Variable dependiente: tipos permitidos, campos mínimos, reglas de fecha
     - Variables independientes: estructura por canal (actividad + spend)
     - Alineación temporal y geográfica obligatoria
     - Auto-detección de roles de columnas
     - Reporte de calidad de datos
     - Week-to-month rollup detallado

## How These Rules Work

### Always Active
- **mmm-project-overview.mdc** is always active and provides context about the project in every conversation

### Context-Sensitive
- The other 9 rules activate automatically when you open or work with files matching their glob patterns
- For example, when editing `backend/mmm/transform/service.py`, the following rules will be active:
  - backend-architecture.mdc
  - data-processing-rules.mdc
  - adstock-saturation-formulas.mdc
- When editing `backend/mmm/ingest/service.py`, these rules activate:
  - backend-architecture.mdc
  - data-requirements.mdc
  - data-processing-rules.mdc

## Benefits

1. **Persistent Context**: The AI always knows your project structure and requirements
2. **Consistent Patterns**: Enforces architectural decisions across all conversations
3. **Mathematical Accuracy**: Formulas and validations are consistently applied
4. **Database Integrity**: Schema and query patterns are maintained
5. **Code Quality**: Best practices are enforced automatically

## Updating Rules

To modify a rule:
1. Edit the corresponding `.mdc` file in `.cursor/rules/`
2. Changes take effect immediately in new conversations
3. Keep rules under 500 lines for optimal performance

## Next Steps

The rules are now active! When you start implementing the MMM platform, Cursor will automatically:
- Suggest correct folder structures
- Apply mathematical formulas correctly
- Enforce data processing rules
- Validate API endpoint patterns
- Ensure database schema consistency
