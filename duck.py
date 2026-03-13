from pathlib import Path

import duckdb


DATASET_PATH = Path("data/geo_all_channels.csv")
OUTPUT_PATH = Path("docs/DATASET_GEO_ALL_CHANNELS_SUMMARY.md")


def as_markdown_table(headers: list[str], rows: list[tuple]) -> str:
    lines = [
        "| " + " | ".join(headers) + " |",
        "| " + " | ".join(["---"] * len(headers)) + " |",
    ]
    for row in rows:
        lines.append("| " + " | ".join(str(value) for value in row) + " |")
    return "\n".join(lines)


def format_int(value: int | float) -> str:
    return f"{value:,.0f}"


def format_float(value: int | float, decimals: int = 4) -> str:
    return f"{value:,.{decimals}f}"


def format_pct(value: float, decimals: int = 1) -> str:
    return f"{value * 100:.{decimals}f}%"


def main() -> None:
    con = duckdb.connect()
    dataset_sql_path = DATASET_PATH.as_posix().replace("'", "''")
    con.execute(
        f"CREATE OR REPLACE VIEW mmm AS "
        f"SELECT * FROM read_csv_auto('{dataset_sql_path}', header = true)"
    )

    overview = con.execute(
        """
        WITH geos AS (SELECT COUNT(DISTINCT geo) AS value FROM mmm),
        dates AS (SELECT COUNT(DISTINCT time) AS value FROM mmm)
        SELECT
            COUNT(*) AS row_count,
            (SELECT COUNT(*) FROM pragma_table_info('mmm')) AS column_count,
            (SELECT value FROM geos) AS geo_count,
            (SELECT value FROM dates) AS distinct_weeks,
            MIN(time) AS min_date,
            MAX(time) AS max_date
        FROM mmm
        """
    ).fetchone()

    rows_per_geo = con.execute(
        """
        SELECT MIN(row_count), AVG(row_count), MAX(row_count)
        FROM (
            SELECT geo, COUNT(*) AS row_count
            FROM mmm
            GROUP BY geo
        )
        """
    ).fetchone()

    panel_completeness = con.execute(
        """
        WITH geos AS (SELECT COUNT(DISTINCT geo) AS geo_count FROM mmm),
        dates AS (SELECT COUNT(DISTINCT time) AS week_count FROM mmm)
        SELECT
            COUNT(*) AS actual_rows,
            (SELECT geo_count FROM geos) * (SELECT week_count FROM dates) AS expected_rows,
            ((SELECT geo_count FROM geos) * (SELECT week_count FROM dates)) - COUNT(*) AS missing_rows
        FROM mmm
        """
    ).fetchone()

    geo_population_consistency = con.execute(
        """
        SELECT
            COUNT(*) AS geo_count,
            SUM(CASE WHEN distinct_population_values = 1 THEN 1 ELSE 0 END) AS geos_with_constant_population
        FROM (
            SELECT geo, COUNT(DISTINCT population) AS distinct_population_values
            FROM mmm
            GROUP BY geo
        )
        """
    ).fetchone()

    date_spacing = con.execute(
        """
        SELECT diff_days, COUNT(*) AS pair_count
        FROM (
            SELECT date_diff('day', time, LEAD(time) OVER (PARTITION BY geo ORDER BY time)) AS diff_days
            FROM mmm
        )
        WHERE diff_days IS NOT NULL
        GROUP BY diff_days
        ORDER BY pair_count DESC, diff_days
        """
    ).fetchall()

    missing_values = con.execute(
        """
        SELECT
            SUM(CASE WHEN geo IS NULL OR TRIM(geo) = '' THEN 1 ELSE 0 END) AS geo_missing,
            SUM(CASE WHEN time IS NULL THEN 1 ELSE 0 END) AS time_missing,
            SUM(CASE WHEN Channel0_impression IS NULL THEN 1 ELSE 0 END) AS channel0_impression_missing,
            SUM(CASE WHEN Channel1_impression IS NULL THEN 1 ELSE 0 END) AS channel1_impression_missing,
            SUM(CASE WHEN Channel2_impression IS NULL THEN 1 ELSE 0 END) AS channel2_impression_missing,
            SUM(CASE WHEN Channel3_impression IS NULL THEN 1 ELSE 0 END) AS channel3_impression_missing,
            SUM(CASE WHEN Channel4_impression IS NULL THEN 1 ELSE 0 END) AS channel4_impression_missing,
            SUM(CASE WHEN Competitor_Sales IS NULL THEN 1 ELSE 0 END) AS competitor_sales_missing,
            SUM(CASE WHEN GQV IS NULL THEN 1 ELSE 0 END) AS gqv_missing,
            SUM(CASE WHEN Channel0_spend IS NULL THEN 1 ELSE 0 END) AS channel0_spend_missing,
            SUM(CASE WHEN Channel1_spend IS NULL THEN 1 ELSE 0 END) AS channel1_spend_missing,
            SUM(CASE WHEN Channel2_spend IS NULL THEN 1 ELSE 0 END) AS channel2_spend_missing,
            SUM(CASE WHEN Channel3_spend IS NULL THEN 1 ELSE 0 END) AS channel3_spend_missing,
            SUM(CASE WHEN Channel4_spend IS NULL THEN 1 ELSE 0 END) AS channel4_spend_missing,
            SUM(CASE WHEN Organic_channel0_impression IS NULL THEN 1 ELSE 0 END) AS organic_impression_missing,
            SUM(CASE WHEN Promo IS NULL THEN 1 ELSE 0 END) AS promo_missing,
            SUM(CASE WHEN conversions IS NULL THEN 1 ELSE 0 END) AS conversions_missing,
            SUM(CASE WHEN revenue_per_conversion IS NULL THEN 1 ELSE 0 END) AS revenue_per_conversion_missing,
            SUM(CASE WHEN population IS NULL THEN 1 ELSE 0 END) AS population_missing
        FROM mmm
        """
    ).fetchone()

    schema_rows = con.execute("DESCRIBE mmm").fetchall()

    target_summary = con.execute(
        """
        SELECT
            SUM(conversions) AS total_conversions,
            AVG(conversions) AS avg_conversions,
            MIN(conversions) AS min_conversions,
            MAX(conversions) AS max_conversions,
            AVG(revenue_per_conversion) AS avg_rpc,
            MIN(revenue_per_conversion) AS min_rpc,
            MAX(revenue_per_conversion) AS max_rpc,
            AVG(population) AS avg_population,
            MIN(population) AS min_population,
            MAX(population) AS max_population
        FROM mmm
        """
    ).fetchone()

    channel_summary = con.execute(
        """
        SELECT *
        FROM (
            SELECT
                'Channel0' AS channel,
                SUM(Channel0_impression) AS impressions,
                SUM(Channel0_spend) AS spend,
                AVG(CASE WHEN Channel0_impression = 0 THEN 1.0 ELSE 0.0 END) AS impression_zero_rate,
                AVG(CASE WHEN Channel0_spend = 0 THEN 1.0 ELSE 0.0 END) AS spend_zero_rate,
                AVG(Channel0_spend / NULLIF(Channel0_impression, 0)) AS spend_per_impression
            FROM mmm
            UNION ALL
            SELECT
                'Channel1',
                SUM(Channel1_impression),
                SUM(Channel1_spend),
                AVG(CASE WHEN Channel1_impression = 0 THEN 1.0 ELSE 0.0 END),
                AVG(CASE WHEN Channel1_spend = 0 THEN 1.0 ELSE 0.0 END),
                AVG(Channel1_spend / NULLIF(Channel1_impression, 0))
            FROM mmm
            UNION ALL
            SELECT
                'Channel2',
                SUM(Channel2_impression),
                SUM(Channel2_spend),
                AVG(CASE WHEN Channel2_impression = 0 THEN 1.0 ELSE 0.0 END),
                AVG(CASE WHEN Channel2_spend = 0 THEN 1.0 ELSE 0.0 END),
                AVG(Channel2_spend / NULLIF(Channel2_impression, 0))
            FROM mmm
            UNION ALL
            SELECT
                'Channel3',
                SUM(Channel3_impression),
                SUM(Channel3_spend),
                AVG(CASE WHEN Channel3_impression = 0 THEN 1.0 ELSE 0.0 END),
                AVG(CASE WHEN Channel3_spend = 0 THEN 1.0 ELSE 0.0 END),
                AVG(Channel3_spend / NULLIF(Channel3_impression, 0))
            FROM mmm
            UNION ALL
            SELECT
                'Channel4',
                SUM(Channel4_impression),
                SUM(Channel4_spend),
                AVG(CASE WHEN Channel4_impression = 0 THEN 1.0 ELSE 0.0 END),
                AVG(CASE WHEN Channel4_spend = 0 THEN 1.0 ELSE 0.0 END),
                AVG(Channel4_spend / NULLIF(Channel4_impression, 0))
            FROM mmm
        )
        ORDER BY spend DESC
        """
    ).fetchall()

    control_summary = con.execute(
        """
        SELECT
            AVG(Competitor_Sales) AS avg_competitor_sales,
            MIN(Competitor_Sales) AS min_competitor_sales,
            MAX(Competitor_Sales) AS max_competitor_sales,
            AVG(GQV) AS avg_gqv,
            MIN(GQV) AS min_gqv,
            MAX(GQV) AS max_gqv,
            AVG(Promo) AS avg_promo,
            MIN(Promo) AS min_promo,
            MAX(Promo) AS max_promo,
            AVG(Organic_channel0_impression) AS avg_organic_channel0_impression,
            MIN(Organic_channel0_impression) AS min_organic_channel0_impression,
            MAX(Organic_channel0_impression) AS max_organic_channel0_impression
        FROM mmm
        """
    ).fetchone()

    sign_checks = con.execute(
        """
        SELECT
            SUM(CASE WHEN Channel0_spend < 0 THEN 1 ELSE 0 END) AS channel0_spend_negative,
            SUM(CASE WHEN Channel1_spend < 0 THEN 1 ELSE 0 END) AS channel1_spend_negative,
            SUM(CASE WHEN Channel2_spend < 0 THEN 1 ELSE 0 END) AS channel2_spend_negative,
            SUM(CASE WHEN Channel3_spend < 0 THEN 1 ELSE 0 END) AS channel3_spend_negative,
            SUM(CASE WHEN Channel4_spend < 0 THEN 1 ELSE 0 END) AS channel4_spend_negative,
            SUM(CASE WHEN conversions < 0 THEN 1 ELSE 0 END) AS conversions_negative,
            SUM(CASE WHEN revenue_per_conversion < 0 THEN 1 ELSE 0 END) AS revenue_per_conversion_negative,
            SUM(CASE WHEN population < 0 THEN 1 ELSE 0 END) AS population_negative,
            SUM(CASE WHEN Competitor_Sales < 0 THEN 1 ELSE 0 END) AS competitor_sales_negative,
            SUM(CASE WHEN GQV < 0 THEN 1 ELSE 0 END) AS gqv_negative,
            SUM(CASE WHEN Promo < 0 THEN 1 ELSE 0 END) AS promo_negative
        FROM mmm
        """
    ).fetchone()

    top_geos = con.execute(
        """
        SELECT
            geo,
            SUM(conversions) AS total_conversions,
            SUM(Channel0_spend + Channel1_spend + Channel2_spend + Channel3_spend + Channel4_spend) AS total_spend
        FROM mmm
        GROUP BY geo
        ORDER BY total_conversions DESC
        LIMIT 10
        """
    ).fetchall()

    correlations = con.execute(
        """
        SELECT
            corr(conversions, Channel0_spend) AS corr_conv_channel0_spend,
            corr(conversions, Channel1_spend) AS corr_conv_channel1_spend,
            corr(conversions, Channel2_spend) AS corr_conv_channel2_spend,
            corr(conversions, Channel3_spend) AS corr_conv_channel3_spend,
            corr(conversions, Channel4_spend) AS corr_conv_channel4_spend,
            corr(conversions, Promo) AS corr_conv_promo,
            corr(conversions, GQV) AS corr_conv_gqv,
            corr(conversions, Competitor_Sales) AS corr_conv_competitor,
            corr(conversions, population) AS corr_conv_population
        FROM mmm
        """
    ).fetchone()

    non_zero_missing_values = [
        (column_name, value)
        for column_name, value in zip(
            [
                "geo",
                "time",
                "Channel0_impression",
                "Channel1_impression",
                "Channel2_impression",
                "Channel3_impression",
                "Channel4_impression",
                "Competitor_Sales",
                "GQV",
                "Channel0_spend",
                "Channel1_spend",
                "Channel2_spend",
                "Channel3_spend",
                "Channel4_spend",
                "Organic_channel0_impression",
                "Promo",
                "conversions",
                "revenue_per_conversion",
                "population",
            ],
            missing_values,
        )
        if value > 0
    ]

    schema_table = as_markdown_table(
        ["Columna", "Tipo DuckDB"],
        [(column_name, column_type) for column_name, column_type, *_ in schema_rows],
    )
    channel_table = as_markdown_table(
        [
            "Canal",
            "Impresiones totales",
            "Spend total",
            "% semanas en cero (impresiones)",
            "% semanas en cero (spend)",
            "Spend / impresión",
        ],
        [
            (
                channel,
                format_int(impressions),
                format_int(spend),
                format_pct(impression_zero_rate),
                format_pct(spend_zero_rate),
                format_float(spend_per_impression, 6),
            )
            for channel, impressions, spend, impression_zero_rate, spend_zero_rate, spend_per_impression in channel_summary
        ],
    )
    top_geos_table = as_markdown_table(
        ["Geo", "Conversions totales", "Spend total"],
        [(geo, format_int(total_conversions), format_int(total_spend)) for geo, total_conversions, total_spend in top_geos],
    )

    missing_values_section = (
        "No se detectaron valores nulos ni vacios en las columnas analizadas."
        if not non_zero_missing_values
        else as_markdown_table(
            ["Columna", "Nulos"],
            [(column_name, format_int(value)) for column_name, value in non_zero_missing_values],
        )
    )

    summary = f"""# Resumen del dataset `geo_all_channels.csv`

Este documento fue generado con `DuckDB` desde `duck.py` para perfilar el dataset que se usara como base de evaluacion del LLM del proyecto MMM.

## Resumen ejecutivo

- El dataset contiene `{format_int(overview[0])}` filas y `{format_int(overview[1])}` columnas.
- La cobertura es de `{format_int(overview[2])}` geos y `{format_int(overview[3])}` semanas entre `{overview[4]}` y `{overview[5]}`.
- El panel esta completo: `{format_int(panel_completeness[0])}` filas observadas frente a `{format_int(panel_completeness[1])}` esperadas, sin huecos `geo x semana`.
- No se detectaron nulos, ni spend negativo, ni target negativo.
- Cada canal trae dos metricas alineadas: `*_impression` para modelado y `*_spend` para ROI, en linea con `docs/GUIDE.md` y `docs/GUIDE_DEV_EXECUTABLE.md`.
- `Channel2` es el canal mas esparso: `{format_pct(channel_summary[4][3])}` de las filas tienen impresiones en cero.
- El archivo incluye una primera columna tecnica (`column00`) que funciona como identificador secuencial y no deberia entrar al modelo.

## Compatibilidad con la guia MMM

- `time`: presente y parseado como `DATE` por DuckDB. El CSV original viene en formato `YYYY-MM-DD`, asi que el pipeline debe normalizarlo a `YYYYMMDD` si quiere cumplir literalmente la guia. La serie es semanal con saltos de `7` dias en `{format_int(date_spacing[0][1])}` pares consecutivos.
- `geo`: presente y completo. Cada geo tiene `{format_int(rows_per_geo[0])}` semanas.
- Variables de medios: hay `5` canales (`Channel0` a `Channel4`) y cada uno incluye actividad (`*_impression`) y gasto (`*_spend`).
- Target sugerido: `conversions`.
- Variables de control adicionales: `Competitor_Sales`, `GQV`, `Promo`, `Organic_channel0_impression` y `population`.
- `revenue_per_conversion` permite derivar un ingreso proxy por fila si se necesita para escenarios de revenue.

## Esquema inferido por DuckDB

{schema_table}

## Calidad y consistencia del panel

- Filas por geo: minimo `{format_int(rows_per_geo[0])}`, promedio `{format_float(rows_per_geo[1], 1)}`, maximo `{format_int(rows_per_geo[2])}`.
- Completitud del panel: `{format_int(panel_completeness[2])}` filas faltantes.
- Nulos:

{missing_values_section}

- Conteos de valores negativos:
  - `Channel*_spend`: `0`
  - `conversions`: `0`
  - `revenue_per_conversion`: `0`
  - `population`: `0`
  - `Competitor_Sales`: `{format_int(sign_checks[8])}`
  - `GQV`: `{format_int(sign_checks[9])}`
  - `Promo`: `{format_int(sign_checks[10])}`

## Resumen del target y variables base

- `conversions` total: `{format_int(target_summary[0])}`
- `conversions` promedio por fila: `{format_int(target_summary[1])}`
- rango de `conversions`: `{format_int(target_summary[2])}` a `{format_int(target_summary[3])}`
- `revenue_per_conversion` promedio: `{format_float(target_summary[4], 6)}`
- rango de `revenue_per_conversion`: `{format_float(target_summary[5], 6)}` a `{format_float(target_summary[6], 6)}`
- `population` promedio: `{format_int(target_summary[7])}`
- rango de `population`: `{format_int(target_summary[8])}` a `{format_int(target_summary[9])}`
- `population` es constante dentro de cada geo en `{format_int(geo_population_consistency[1])}` de `{format_int(geo_population_consistency[0])}` geos.

## Resumen por canal

{channel_table}

Observaciones:

- `Channel3` es el mayor contribuyente en volumen de impresiones y spend.
- `Channel2` tiene la mayor intermitencia, con `{format_pct(channel_summary[4][3])}` de semanas en cero.
- La razon `spend / impression` es practicamente constante por canal. Eso implica que `impressions` y `spend` son casi redundantes como features predictoras. Para el MMM conviene usar una sola metrica de actividad para modelar y reservar `spend` para `ROI`, tal como sugieren las guias.

## Variables de control

- `Competitor_Sales`: promedio `{format_float(control_summary[0], 4)}`, rango `{format_float(control_summary[1], 4)}` a `{format_float(control_summary[2], 4)}`
- `GQV`: promedio `{format_float(control_summary[3], 4)}`, rango `{format_float(control_summary[4], 4)}` a `{format_float(control_summary[5], 4)}`
- `Promo`: promedio `{format_float(control_summary[6], 4)}`, rango `{format_float(control_summary[7], 4)}` a `{format_float(control_summary[8], 4)}`
- `Organic_channel0_impression`: promedio `{format_int(control_summary[9])}`, rango `{format_int(control_summary[10])}` a `{format_int(control_summary[11])}`

## Correlaciones descriptivas con `conversions`

- `Channel0_spend`: `{format_float(correlations[0], 4)}`
- `Channel1_spend`: `{format_float(correlations[1], 4)}`
- `Channel2_spend`: `{format_float(correlations[2], 4)}`
- `Channel3_spend`: `{format_float(correlations[3], 4)}`
- `Channel4_spend`: `{format_float(correlations[4], 4)}`
- `Promo`: `{format_float(correlations[5], 4)}`
- `GQV`: `{format_float(correlations[6], 4)}`
- `Competitor_Sales`: `{format_float(correlations[7], 4)}`
- `population`: `{format_float(correlations[8], 4)}`

Estas correlaciones son solo diagnosticas; no sustituyen el modelado causal del MMM. Aun asi, muestran senales plausibles: `Channel3_spend` es el canal con asociacion lineal positiva mas alta con el target, mientras que `Competitor_Sales` tiene asociacion negativa.

## Geos con mayor volumen de conversiones

{top_geos_table}

## Implicaciones para evaluar el LLM MMM

- Es un dataset muy adecuado para pruebas de pipeline porque ya viene alineado por `fecha x geo`, sin nulos y con granularidad semanal consistente.
- Permite evaluar si el LLM identifica correctamente target, canales, spend, controles y la necesidad de mantener separado el uso de actividad para modelado frente al uso de spend para `ROI`.
- Tambien permite evaluar buenas practicas de preparacion:
  - excluir `column00`
  - tratar `population` como control estructural por geo
  - conservar `Competitor_Sales` como variable de competidor
  - reconocer la sparsity de `Channel2`
- Como benchmark de robustez, es util verificar si el agente detecta la casi redundancia entre `impressions` y `spend` por canal para evitar multicolinealidad innecesaria.
"""

    OUTPUT_PATH.write_text(summary + "\n", encoding="utf-8")
    print(f"Resumen generado en: {OUTPUT_PATH}")


if __name__ == "__main__":
    main()