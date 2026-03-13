# Especificación Ejecutable de Desarrollo (MMM)

Documento operativo para implementar una web app simple de Marketing Mix Modeling con:

- Backend: `FastAPI`
- Frontend: `React` + `Vite`
- Despliegue: `Docker`
- Tooling Python: `uv` para todo lo relacionado a Python

---

## 1. Objetivo

Construir un sistema MMM que permita:

- Cuantificar el impacto de actividades de marketing sobre una variable objetivo (ventas, ingresos o KPI).
- Descomponer ventas en contribuciones por canal.
- Estimar `ROI` promedio y marginal.
- Optimizar asignación presupuestaria.
- Ejecutar un pipeline completo: preparación, transformación, optimización, modelado dinámico, validación, visualización y exportación.

---

## 2. Inputs

### 2.1 Variable dependiente (target)

Tipos permitidos:

- Ventas en valor monetario.
- Ventas en volumen (unidades).
- Conversiones u otros KPI.

Campos mínimos:

- Fecha.
- Variable objetivo.
- Unidad geográfica (opcional).

Reglas de fecha y granularidad:

- Formato consistente semanal o mensual en `YYYYMMDD`.
- El parsing debe probar la mayor cantidad de formatos posibles.
- Si una semana cae en dos meses, hacer rollup al mes con la parte proporcional de mayor días.

### 2.2 Variables independientes (medios)

Por cada canal:

- Fecha.
- Unidad geográfica.
- Métrica de actividad (`Impresiones`, `GRPs`, `Clicks`, `Asistentes`, etc.) para modelado.
- Inversión (`Spend`) para cálculo de `ROI`.

Reglas de consistencia:

- Alineación temporal y geográfica entre target y medios.
- Misma granularidad temporal entre datasets.

### 2.3 Configuración del modelado

Parámetros/flags:

- Estacionalidad: `on/off`.
- Frecuencia estacional:
  - `12` (mensual)
  - `52` (semanal)
- Grado Fourier recomendado: `2` o `3`.
- Parámetros de transformación por canal:
  - `λ` (adstock): `0 ≤ λ ≤ 1`
  - `α`, `γ` (saturación Hill)
- Split train/validación.
- Métrica de optimización: `RMSE` o `MAPE`.

---

## 3. Proceso

### 3.1 Preparación y normalización de datos

Pasos:

1. Ingerir target y medios.
2. Estandarizar fechas y validar periodicidad.
3. Aplicar regla de rollup semana->mes cuando corresponda.
4. Alinear tablas por fecha y geografía.
5. Validar campos obligatorios.

### 3.2 Transformaciones de medios

#### 3.2.1 Adstock (solo para canales de medio)

Fórmula:

- `Adstock_t = Spend_t + λ × Adstock_{t-1}`

Interpretación:

- `λ` alto implica mayor persistencia.

Rangos orientativos de `λ`:

- Social: `0.30 – 0.45`
- Display/Search: `0.45 – 0.60`
- Online Video: `0.60 – 0.80`
- TV: `0.80 – 0.90`

#### 3.2.2 Saturación (Hill)

Fórmula:

- `X_sat = Stock^α / (Stock^α + γ^α)`

Interpretación:

- `α`: controla pendiente.
- `γ`: punto de media saturación.

Regla:

- Al modelo entra la variable transformada (adstock + saturación).

### 3.3 Optimización de parámetros

Objetivo:

- Estimar `λ`, `α`, `γ` minimizando error en validación (ejemplo: `Optuna`).

Procedimiento:

1. Dividir train/validación.
2. Proponer combinaciones de parámetros.
3. Aplicar adstock y saturación.
4. Ajustar modelo.
5. Calcular error (`RMSE` o `MAPE`).
6. Seleccionar mejor combinación.

### 3.4 Modelo Lineal Dinámico (DLM)

Ecuación:

- `Ventas_t = Base_t + Σ (β_i,t × Medio_i,t) + Estacionalidad_t + Error_t`

Componentes mínimos:

- `β_i,t` (beta dinámica).
- Base estructural.
- Discount factor para base y canales.
- Beta prior.

Regla de inicialización de beta priors:

- Deben partir de una regresión multivariada común (`Ridge`, `RF` u `OLS`).

Control opcional:

- Lag de ventas como término autorregresivo.

### 3.5 Estacionalidad

Requisitos:

- El usuario debe poder activarla/desactivarla.
- Método recomendado: términos de Fourier.
- Frecuencia: `12` (mensual) o `52` (semanal).
- Grado sugerido: `2` o `3`.

### 3.6 Validación del modelo

Ejecutar validaciones económicas, estadísticas y de estabilidad (sección 4).

### 3.7 Cálculo de ROI

- `ROI promedio = Contribución / Inversión`
- `ROI marginal`: impacto incremental.

### 3.8 Visualización y exportación

Generar visualizaciones y artefactos exportables definidos en sección 5.

### 3.9 Flujo E2E resumido

1. Preparación de datos.
2. Transformación (`Adstock + Saturación`).
3. Optimización.
4. Estimación del modelo dinámico.
5. Validación.
6. Visualización.
7. Cálculo de ROI.
8. Exportación de resultados.

---

## 4. Validaciones

### 4.1 Consistencia económica (con tabla)

Incluir tabla de counts de negativos.

Checks:

- Contribuciones de medios propios no negativas.
- Variables de competidores negativas.

### 4.2 Diagnóstico estadístico (con tabla)

Incluir:

- `RMSE`
- `MAPE`
- `Durbin-Watson` (autocorrelación), con referencia `≈ 2` como ausencia de autocorrelación.
- `SHapiro.Wilkins`

### 4.3 Estabilidad

Verificar:

- Base estable.
- Betas coherentes en el tiempo.

---

## 5. Outputs

### 5.1 Entregables analíticos

- Contribuciones por canal y periodo.
- Betas dinámicas por canal.
- Curvas de saturación por canal.
- `ROI` promedio y marginal.

### 5.2 Visualizaciones obligatorias

1. Descomposición de ventas (stacked).

![][image1]

1. Evolución de betas dinámicas.
2. Curvas de saturación por canal.

![][image2]

1. Visualizaciones de ROI.

![][image3]

![][image4]

### 5.3 Exportación y reproducibilidad

La aplicación debe permitir:

- Exportar y cargar datos transformados (preprocesamiento).
- Exportar y cargar parámetros estimados (los que entran al `DLM`).
- Generar archivo `Excel` con contribuciones, betas, saturación y `ROI`.

### 5.4 Alineación con stack de implementación

Backend (`FastAPI`):

- Endpoints para carga/validación de inputs.
- Endpoints para transformaciones.
- Endpoints para optimización.
- Endpoints para estimación DLM.
- Endpoints para validaciones/ROI.
- Endpoints para exportación.
- Usar `uv` para gestión de entorno virtual, instalación de dependencias y ejecución de comandos Python.

Frontend (`React` + `Vite`):

- Subida de datasets.
- Configuración de parámetros y estacionalidad.
- Ejecución por etapas o E2E.
- Vista de tablas, métricas y gráficas.
- Descarga de artefactos.

Docker:

- Contenerizar backend y frontend.
- Orquestar servicios para ejecución local reproducible.
- Definir variables de entorno y persistencia mínima de artefactos.

---

## 6. Criterios de aceptación

La implementación se acepta si se cumplen todos:

1. Objetivo funcional

- El sistema estima contribuciones por canal, calcula ROI y soporta optimización presupuestaria.

1. Inputs

- Se aceptan los tipos de target definidos.
- Cada canal incluye fecha, geografía, actividad y spend.
- Se aplica correctamente la regla semana-mes.
- Se garantiza alineación temporal/geográfica.

1. Proceso

- Se aplican fórmulas de Adstock y Hill.
- Se optimizan `λ`, `α`, `γ` con split train/validación y métrica `RMSE` o `MAPE`.
- Se estima DLM con base, betas dinámicas, discount factors y priors iniciales desde `Ridge`/`RF`/`OLS`.
- Estacionalidad configurable con Fourier (`12`/`52`, grado `2` o `3`).

1. Validaciones

- Existe tabla de consistencia económica con counts de negativos.
- Existe tabla de diagnóstico con `RMSE`, `MAPE`, `Durbin-Watson`, `SHapiro.Wilkins`.
- Se evidencia estabilidad de base y coherencia temporal de betas.

1. Outputs

- Se generan contribuciones, betas, saturación y ROI promedio/marginal.
- Se generan visualizaciones obligatorias (`image1`, `image2`, `image3`, `image4`).
- Se habilita exportación/carga de transformados y parámetros.
- Se genera Excel con contribuciones, betas, saturación y ROI.

1. Stack y deployment

- Solución planteada como web app simple con `FastAPI` + `React` + `Vite`.
- Solución dockerizada para deployment reproducible.

