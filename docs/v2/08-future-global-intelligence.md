# 08 · Future: global cardiovascular intelligence

**Status: planned, not built.** V2 contains no global statistics, maps or country data, and invents none. The
site lists the capability under *Planned · not built*.

## Purpose

Country and regional views of cardiovascular disease (mortality, prevalence, risk factors, research activity), where
every number can be traced to a source, a reporting period and a licence.

## Data model (proposed)

Every displayed value is an `Observation`; nothing is shown without its provenance.

```ts
interface Observation {
  indicator: IndicatorId;        // e.g. "ihd_age_standardised_mortality"
  area: { code: string; level: "world" | "region" | "country" | "subnational"; name: LocalisedText };
  period: { start: string; end: string; granularity: "year" | "quarter" };
  value: number | null;          // null = not reported, never imputed silently
  unit: string;                  // e.g. "per 100,000"
  uncertainty?: { lower: number; upper: number; level: number };
  source: { publisher: string; dataset: string; version: string; url: string; retrieved: string };
  licence: { id: string; attributionText: string; url: string };
  methodNote?: string;           // age-standardisation, definitions, breaks in series
}
```

Rules:

* Area codes follow ISO 3166 (countries) with an explicit list for regions; names are localised separately.
* Comparisons across sources require the same indicator definition and standardisation; otherwise the UI shows them
  side by side, not on one scale.
* Missing data stays missing. No interpolation without a visible method note.
* Localisation: number, date and unit formatting by locale; text through a message catalogue.

## Proposed architecture

| Concern | Plan |
|---|---|
| Ingestion | Offline, scripted imports of licensed datasets into versioned, read-only tables; each import records source version and checksum |
| Serving | A separate read-only API router (`/api/v1/global/*`); never shares storage with the assessment |
| Frontend | `/global` route and `features/global`; maps as accessible SVG with a data table equivalent; charts follow 04 |
| Caching | Statically generated per dataset version; revalidated only when a new import is published |
| Review | Each dataset's definitions reviewed before publication; known limitations shown with the data |

## Prerequisites before any release

1. Licensed sources whose terms allow republication, with attribution text.
2. The provenance fields above populated for every observation.
3. A reviewed indicator catalogue (definitions, standardisation, caveats).
4. Accessible alternatives for every map and chart.
