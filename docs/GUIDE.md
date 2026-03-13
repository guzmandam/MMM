# Especificación Ejecutable de Desarrollo: Marketing Mix Model (MMM)

## 1) Objetivo

Definir una guía operativa y verificable para construir una web app de MMM de alcance completo, con:
- Backend en `FastAPI`.
- Frontend en `React` + `Vite`.
- Despliegue reproducible con `Docker`.

El sistema debe permitir:
- Cuantificar el impacto de las actividades de marketing sobre una variable objetivo (ventas, ingresos o KPI).
- Descomponer ventas en contribuciones atribuibles por canal.
- Estimar retorno de inversión (`ROI`) promedio y marginal.
- Optimizar la asignación presupuestaria.
- Ejecutar un pipeline dinámico: preparación de datos, transformaciones, optimización, modelado, validación, visualización y exportación.

---

## 2) Inputs

### 2.1 Input principal: variable dependiente (resultado a explicar)

Tipos permitidos:
- Ventas en valor monetario.
- Ventas en volumen (unidades).
- Conversiones u otro KPI de desempeño.

Campos mínimos requeridos:
- Fecha.
- Variable objetivo.
- Unidad geográfica (opcional).

Reglas obligatorias de fecha y granularidad:
- Soportar formato consistente semanal o mensual en `YYYYMMDD`.
- Probar la mayor cantidad de formatos posibles al momento del parsing.
- Si una semana cae en dos meses, hacer rollup al mes con la parte proporcional de mayor días.

### 2.2 Inputs de medios: variables independientes por canal

Cada canal de marketing debe incluir:
- Fecha.
- Unidad geográfica.
- Métrica de actividad (`Impresiones`, `GRPs`, `Clicks`, `Asistentes`, etc.). Esta variable se usa para modelar.
- Inversión (`Spend`). Esta variable se usa para cálculo de `ROI`.

Reglas de integridad:
- Todos los datasets deben quedar alineados temporal y geográficamente.
- La granularidad del dataset de medios debe coincidir con la del target.

### 2.3 Configuración de modelado (input de usuario/sistema)

Parámetros y flags configurables:
- Activación de estacionalidad (`on/off`).
- Frecuencia de estacionalidad:
  - `12` para datos mensuales.
  - `52` para datos semanales.
- Grado de Fourier sugerido: `2` o `3`.
- Parámetros de transformación por canal:
  - `λ` (adstock decay), con restricción `0 ≤ λ ≤ 1`.
  - `α` y `γ` (función de saturación tipo Hill).
- División entrenamiento/validación.
- Métrica objetivo de optimización: `RMSE` o `MAPE`.

---

## 3) Proceso

## 3.1 Paso 1: Preparación y normalización de datos

Checklist de ejecución:
1. Ingerir variable dependiente y medios.
2. Estandarizar fechas y validar periodicidad (semanal o mensual).
3. Aplicar regla de rollup semanal->mensual cuando una semana abarque dos meses.
4. Alinear todas las tablas por fecha y geografía.
5. Validar campos obligatorios antes de continuar.

## 3.2 Paso 2: Transformaciones de medios

### 3.2.1 Adstock (solo válido para canales de medio)

Definición:
- Modela efecto acumulado y decreciente de la inversión publicitaria.

Fórmula:
- `Adstock_t = Spend_t + λ × Adstock_{t-1}`

Interpretación:
- `λ` alto implica mayor persistencia del efecto.

Rangos orientativos de `λ` por tipo de canal:
- Social: `0.30 – 0.45`
- Display/Search: `0.45 – 0.60`
- Online Video: `0.60 – 0.80`
- TV: `0.80 – 0.90`

### 3.2.2 Saturación (rendimientos decrecientes)

Definición:
- Modela la disminución del rendimiento marginal a medida que aumenta la presión publicitaria.

Función Hill:
- `X_sat = Stock^α / (Stock^α + γ^α)`

Interpretación:
- `α` controla la pendiente.
- `γ` define el punto de media saturación.

Regla de modelado:
- La variable que entra al modelo final es la variable transformada (adstock + saturación).

## 3.3 Paso 3: Optimización de parámetros

Objetivo:
- Estimar `λ`, `α` y `γ` por optimización (por ejemplo con `Optuna`), minimizando error en validación.

Procedimiento obligatorio:
1. Dividir datos en entrenamiento y validación.
2. Proponer combinaciones de parámetros.
3. Aplicar transformaciones de adstock y saturación.
4. Ajustar el modelo.
5. Calcular error (`RMSE` o `MAPE`).
6. Seleccionar parámetros con menor error.

## 3.4 Paso 4: Estimación del Modelo Lineal Dinámico (DLM)

Ecuación base:
- `Ventas_t = Base_t + Σ (β_i,t × Medio_i,t) + Estacionalidad_t + Error_t`

Componentes mínimos:
- Beta dinámica (`β_i,t`).
- Base estructural.
- Discount Factor para base y canales.
- Beta prior.

Regla para beta prior:
- La primera propuesta de beta priors debe provenir de una regresión multivariada común, por ejemplo `Ridge regression`, `RF` u `OLS`.

Control opcional:
- Incluir lag de ventas como término autorregresivo.

## 3.5 Paso 5: Modelado de estacionalidad

Condición:
- El usuario debe poder activar/desactivar estacionalidad.

Método recomendado:
- Términos de Fourier para capturar ciclos periódicos.

Parámetros:
- Frecuencia `12` (mensual) o `52` (semanal).
- Grado sugerido: `2` o `3`.

## 3.6 Paso 6: Validación del modelo

Aplicar validaciones económicas, estadísticas y de estabilidad (detalladas en la sección 4).

## 3.7 Paso 7: Cálculo de ROI

Definiciones:
- `ROI promedio = Contribución / Inversión`
- El `ROI marginal` debe considerar impacto incremental.

## 3.8 Paso 8: Visualización y exportación

Generar visualizaciones clave y artefactos exportables para reproducibilidad (detallados en sección 5).

## 3.9 Flujo metodológico resumido (pipeline E2E)

1. Preparación de datos.
2. Transformación (`Adstock + Saturación`).
3. Optimización.
4. Estimación del modelo dinámico.
5. Validación.
6. Visualización.
7. Cálculo de ROI.
8. Exportación de resultados.

---

## 4) Validaciones

## 4.1 Validación de consistencia económica (incluir tabla)

Debe incluir una tabla de counts de negativos.

Reglas:
- Contribuciones de medios propios deben ser no negativas.
- Variables de competidores deben ser negativas.

## 4.2 Diagnóstico estadístico (incluir tabla)

Tabla obligatoria con:
- `RMSE`
- `MAPE`
- `Durbin-Watson` para autocorrelación.
  - Interpretación esperada: `Durbin-Watson ≈ 2` indica ausencia de autocorrelación.
- `SHapiro.Wilkins`

## 4.3 Validación de estabilidad

Verificar:
- Base estable.
- Betas coherentes en el tiempo.

---

## 5) Outputs

## 5.1 Resultados analíticos del modelo

Entregables:
- Contribuciones por canal y por periodo.
- Betas dinámicas por canal.
- Curvas de saturación por canal.
- `ROI` promedio y `ROI` marginal.

## 5.2 Visualizaciones obligatorias

1. Descomposición de ventas en gráfica stacked.

![][image1]

2. Evolución de betas dinámicas.
3. Curvas de saturación por canal.

![][image2]

4. Visualizaciones relacionadas con ROI.

![][image3]

![][image4]

## 5.3 Exportación y reproducibilidad

La aplicación debe permitir:
- Exportar y cargar datos transformados (preprocesamiento).
- Exportar y cargar parámetros estimados (parámetros que entran al `DLM`).
- Generar archivo `Excel` con contribuciones, betas, saturación y `ROI`.

## 5.4 Lineamientos de implementación por stack (sin código)

### Backend (`FastAPI`)
- Exponer endpoints para:
  - Carga/validación de inputs.
  - Ejecución de transformaciones.
  - Optimización de parámetros.
  - Entrenamiento/estimación del DLM.
  - Cálculo de validaciones y ROI.
  - Exportación de resultados.
- Mantener trazabilidad de configuración y parámetros para reproducibilidad.

### Frontend (`React` + `Vite`)
- Proveer interfaz simple para:
  - Subir datasets.
  - Configurar parámetros y estacionalidad.
  - Ejecutar pipeline por etapas o end-to-end.
  - Visualizar métricas, tablas y gráficas obligatorias.
  - Descargar artefactos exportables.

### Docker (`deployment`)
- Contenerizar backend y frontend.
- Orquestar servicios para ejecución local reproducible.
- Definir estrategia de variables de entorno y persistencia mínima de artefactos.

---

## 6) Criterios de aceptación

Un desarrollo se considera aceptado cuando se cumplen todos los siguientes criterios:

1. **Objetivo funcional completo**
   - El sistema estima contribuciones por canal, calcula ROI y soporta optimización presupuestaria basada en resultados del modelo.

2. **Cumplimiento de inputs**
   - Se aceptan los tipos de variable dependiente definidos.
   - Cada canal contiene fecha, geografía, actividad y spend.
   - Se aplica correctamente la regla de rollup cuando una semana cruza dos meses.
   - Todos los datos quedan alineados temporal y geográficamente.

3. **Cumplimiento del proceso de modelado**
   - Se aplican Adstock y saturación con las fórmulas definidas.
   - Se optimizan `λ`, `α`, `γ` con división train/validación y criterio de error (`RMSE` o `MAPE`).
   - Se estima el DLM con base, betas dinámicas, discount factors y beta priors iniciales desde `Ridge`/`RF`/`OLS`.
   - La estacionalidad es configurable (`on/off`) e implementada con Fourier en frecuencia `12` o `52`, grado `2` o `3`.

4. **Cumplimiento de validaciones**
   - Existe tabla de consistencia económica con counts de negativos.
   - Existe tabla de diagnóstico con `RMSE`, `MAPE`, `Durbin-Watson` y `SHapiro.Wilkins`.
   - Se evidencia estabilidad de base y coherencia temporal de betas.

5. **Cumplimiento de outputs**
   - Se generan contribuciones, betas dinámicas, curvas de saturación y ROI promedio/marginal.
   - Se generan visualizaciones obligatorias, incluyendo las referencias `image1`, `image2`, `image3`, `image4`.
   - Se habilita exportación/carga de transformados y parámetros.
   - Se genera archivo `Excel` con contribuciones, betas, saturación y ROI.

6. **Cumplimiento del stack y despliegue**
   - La solución está planteada para web app simple con backend `FastAPI` y frontend `React` + `Vite`.
   - La solución está dockerizada para facilitar deployment reproducible.