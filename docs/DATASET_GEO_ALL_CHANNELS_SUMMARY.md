# Resumen del dataset `geo_all_channels.csv`

Este documento fue generado con `DuckDB` desde `duck.py` para perfilar el dataset que se usara como base de evaluacion del LLM del proyecto MMM.

## Resumen ejecutivo

- El dataset contiene `6,240` filas y `20` columnas.
- La cobertura es de `40` geos y `156` semanas entre `2021-01-25` y `2024-01-15`.
- El panel esta completo: `6,240` filas observadas frente a `6,240` esperadas, sin huecos `geo x semana`.
- No se detectaron nulos, ni spend negativo, ni target negativo.
- Cada canal trae dos metricas alineadas: `*_impression` para modelado y `*_spend` para ROI, en linea con `docs/GUIDE.md` y `docs/GUIDE_DEV_EXECUTABLE.md`.
- `Channel2` es el canal mas esparso: `64.3%` de las filas tienen impresiones en cero.
- El archivo incluye una primera columna tecnica (`column00`) que funciona como identificador secuencial y no deberia entrar al modelo.

## Compatibilidad con la guia MMM

- `time`: presente y parseado como `DATE` por DuckDB. El CSV original viene en formato `YYYY-MM-DD`, asi que el pipeline debe normalizarlo a `YYYYMMDD` si quiere cumplir literalmente la guia. La serie es semanal con saltos de `7` dias en `6,200` pares consecutivos.
- `geo`: presente y completo. Cada geo tiene `156` semanas.
- Variables de medios: hay `5` canales (`Channel0` a `Channel4`) y cada uno incluye actividad (`*_impression`) y gasto (`*_spend`).
- Target sugerido: `conversions`.
- Variables de control adicionales: `Competitor_Sales`, `GQV`, `Promo`, `Organic_channel0_impression` y `population`.
- `revenue_per_conversion` permite derivar un ingreso proxy por fila si se necesita para escenarios de revenue.

## Esquema inferido por DuckDB

| Columna | Tipo DuckDB |
| --- | --- |
| column00 | BIGINT |
| geo | VARCHAR |
| time | DATE |
| Channel0_impression | DOUBLE |
| Channel1_impression | DOUBLE |
| Channel2_impression | DOUBLE |
| Channel3_impression | DOUBLE |
| Channel4_impression | DOUBLE |
| Competitor_Sales | DOUBLE |
| GQV | DOUBLE |
| Channel0_spend | DOUBLE |
| Channel1_spend | DOUBLE |
| Channel2_spend | DOUBLE |
| Channel3_spend | DOUBLE |
| Channel4_spend | DOUBLE |
| Organic_channel0_impression | DOUBLE |
| Promo | DOUBLE |
| conversions | DOUBLE |
| revenue_per_conversion | DOUBLE |
| population | DOUBLE |

## Calidad y consistencia del panel

- Filas por geo: minimo `156`, promedio `156.0`, maximo `156`.
- Completitud del panel: `0` filas faltantes.
- Nulos:

No se detectaron valores nulos ni vacios en las columnas analizadas.

- Conteos de valores negativos:
  - `Channel*_spend`: `0`
  - `conversions`: `0`
  - `revenue_per_conversion`: `0`
  - `population`: `0`
  - `Competitor_Sales`: `3,238`
  - `GQV`: `3,216`
  - `Promo`: `0`

## Resumen del target y variables base

- `conversions` total: `65,930,714,113`
- `conversions` promedio por fila: `10,565,820`
- rango de `conversions`: `484,031` a `36,712,692`
- `revenue_per_conversion` promedio: `0.020002`
- rango de `revenue_per_conversion`: `0.019650` a `0.020363`
- `population` promedio: `542,419`
- rango de `population`: `136,671` a `994,049`
- `population` es constante dentro de cada geo en `40` de `40` geos.

## Resumen por canal

| Canal | Impresiones totales | Spend total | % semanas en cero (impresiones) | % semanas en cero (spend) | Spend / impresión |
| --- | --- | --- | --- | --- | --- |
| Channel3 | 11,274,497,204 | 87,860,358 | 2.7% | 2.7% | 0.007793 |
| Channel4 | 6,125,670,562 | 47,730,683 | 13.1% | 13.1% | 0.007792 |
| Channel0 | 5,523,420,467 | 40,501,713 | 12.1% | 12.1% | 0.007333 |
| Channel1 | 3,248,578,573 | 31,320,298 | 27.9% | 27.9% | 0.009641 |
| Channel2 | 1,625,551,369 | 12,079,349 | 64.3% | 64.3% | 0.007431 |

Observaciones:

- `Channel3` es el mayor contribuyente en volumen de impresiones y spend.
- `Channel2` tiene la mayor intermitencia, con `64.3%` de semanas en cero.
- La razon `spend / impression` es practicamente constante por canal. Eso implica que `impressions` y `spend` son casi redundantes como features predictoras. Para el MMM conviene usar una sola metrica de actividad para modelar y reservar `spend` para `ROI`, tal como sugieren las guias.

## Variables de control

- `Competitor_Sales`: promedio `-0.0444`, rango `-4.8256` a `3.9247`
- `GQV`: promedio `-0.0337`, rango `-4.2304` a `4.3203`
- `Promo`: promedio `0.4925`, rango `0.0000` a `4.8006`
- `Organic_channel0_impression`: promedio `532,467`, rango `0` a `5,801,781`

## Correlaciones descriptivas con `conversions`

- `Channel0_spend`: `0.4138`
- `Channel1_spend`: `0.2931`
- `Channel2_spend`: `0.1479`
- `Channel3_spend`: `0.4689`
- `Channel4_spend`: `0.3482`
- `Promo`: `0.0802`
- `GQV`: `-0.0095`
- `Competitor_Sales`: `-0.1167`
- `population`: `0.7987`

Estas correlaciones son solo diagnosticas; no sustituyen el modelado causal del MMM. Aun asi, muestran senales plausibles: `Channel3_spend` es el canal con asociacion lineal positiva mas alta con el target, mientras que `Competitor_Sales` tiene asociacion negativa.

## Geos con mayor volumen de conversiones

| Geo | Conversions totales | Spend total |
| --- | --- | --- |
| Geo36 | 3,290,564,867 | 9,761,024 |
| Geo39 | 3,222,846,735 | 7,801,775 |
| Geo10 | 3,093,954,026 | 9,680,096 |
| Geo23 | 2,836,449,818 | 9,937,170 |
| Geo31 | 2,684,669,761 | 8,667,995 |
| Geo7 | 2,578,130,193 | 7,718,127 |
| Geo2 | 2,468,820,186 | 9,432,803 |
| Geo25 | 2,437,115,010 | 7,990,459 |
| Geo17 | 2,201,842,796 | 8,022,049 |
| Geo15 | 2,158,194,090 | 7,353,838 |

## Implicaciones para evaluar el LLM MMM

- Es un dataset muy adecuado para pruebas de pipeline porque ya viene alineado por `fecha x geo`, sin nulos y con granularidad semanal consistente.
- Permite evaluar si el LLM identifica correctamente target, canales, spend, controles y la necesidad de mantener separado el uso de actividad para modelado frente al uso de spend para `ROI`.
- Tambien permite evaluar buenas practicas de preparacion:
  - excluir `column00`
  - tratar `population` como control estructural por geo
  - conservar `Competitor_Sales` como variable de competidor
  - reconocer la sparsity de `Channel2`
- Como benchmark de robustez, es util verificar si el agente detecta la casi redundancia entre `impressions` y `spend` por canal para evitar multicolinealidad innecesaria.

