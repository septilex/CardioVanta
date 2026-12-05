# 04 · Design system: "Clinical Atlas"

## Direction

An anatomical atlas crossed with a precision instrument. Warm atlas paper, near-black ink and a serif display face
carry scientific credibility; a dark "instrument" band, tabular numerals and monospaced identifiers carry
precision. The palette is anatomical: **arterial red** and **venous blue** are the brand pair *and* the only two
directional colours in data (red pushes an estimate towards CAD present, blue towards CAD absent), so colour always
means the same thing. Plate numbering ("Fig. 1") and hairline rules borrow from scientific plates.

Deliberately avoided: gradients as decoration, glassmorphism, ornamental charts, generic card grids, risk-band
colours (green/amber/red) anywhere near a probability.

Source of truth: `src/styles/tokens.css`. Components: `src/styles/components.css`, `src/components/ui/`.

## Colour

| Token | Value | Role |
|---|---|---|
| `--cv-paper` / `--cv-paper-deep` | `#f6f3ee` / `#efe9e0` | Page background / tinted sections |
| `--cv-surface` | `#ffffff` | Cards, tables, form card |
| `--cv-night` / `--cv-night-2` | `#121419` / `#1b1e25` | Instrument band, result headline, footer |
| `--cv-ink` / `-2` / `-3` | `#15171c` / `#383d47` / `#5a606b` | Text: primary, secondary, tertiary |
| `--cv-red` / `-deep` / `-tint` | `#b0122c` / `#8a0d22` / `#f8e7e9` | Brand, primary action, "towards CAD present" |
| `--cv-blue` / `-deep` / `-tint` | `#24508f` / `#1a3d70` / `#e7eef8` | Links, focus, "towards CAD absent" |
| `--cv-ok` / `--cv-caution` / `--cv-critical` (+ tints) | `#1d6a48` / `#7a4f00` / `#9b1c1c` | Status only, never data direction |
| `--cv-rule` / `--cv-rule-strong` | `#ddd5ca` / `#b9ae9f` | Decorative dividers |
| `--cv-control-border` | `#8a7f70` | Boundaries of interactive controls |

### Measured contrast (WCAG 2.2)

Computed from the token values (relative luminance formula), not estimated.

| Pair | Ratio | Requirement |
|---|---|---|
| ink on paper | 16.20:1 | 4.5:1 text |
| ink-2 on paper | 9.85:1 | 4.5:1 |
| ink-3 on paper / paper-deep / surface | 5.71 / 5.24 / 6.32:1 | 4.5:1 |
| red on paper | 6.39:1 | 4.5:1 |
| white on red (primary button) | 7.07:1 | 4.5:1 |
| blue link on paper / surface | 7.24 / 8.02:1 | 4.5:1 |
| ok / caution / critical on their tints | 5.62 / 6.30 / 6.86:1 | 4.5:1 |
| blue-deep on blue-tint / red-deep on red-tint | 9.24 / 8.14:1 | 4.5:1 |
| ink-inverse / ink-inverse-2 on night | 16.05 / 9.02:1 | 4.5:1 |
| red-on-night / blue-on-night on night | 6.72 / 8.90:1 | 4.5:1 |
| control border on surface / paper | 3.92 / 3.55:1 | 3:1 non-text (SC 1.4.11) |
| focus ring (blue) on paper | 7.24:1 | 3:1 non-text |
| chart bars (red / blue) on surface | 7.07 / 8.02:1 | 3:1 non-text |

Decorative rules (`--cv-rule*`) separate content but are not the only way to identify any control.

## Typography

| Role | Face | Size token | Notes |
|---|---|---|---|
| Display (h1, h2, figures) | Newsreader Bold (self-hosted, OFL) | `--cv-text-5xl` hero, `-4xl` h1, `-3xl` h2 | Fluid `clamp()`; balanced wrapping |
| UI and body | Inter 400/500/600/700 (self-hosted, OFL) | 16px body, 14px secondary, 12px labels | Line height 1.6 |
| Numbers | Inter with `tabular-nums` | — | Tables, probabilities, counts |
| Identifiers | System monospace stack | 0.875em | Model IDs, feature codes, plate numbers |

Fonts load through `next/font/local` with `display: swap`; only two families ship (V1 shipped three).

## Space, layout, shape

* 4px base scale: `--cv-space-1` (4px) to `--cv-space-9` (96px). Sections use `--cv-section-y`
  (`clamp(3rem, …, 6rem)`).
* Container: 1200px content width plus a fluid gutter, `clamp(1rem, …, 2.5rem)` (16px on phones).
* Grids: `.cv-grid` (auto-fit, min 16rem), `--2` and `--4` variants, `.cv-split` (5/7 or even, from 1024px).
* Radii 4px (controls), 8px (buttons, callouts), 14px (cards). Shadows are rare: one for raised cards, one for hover.

## Components

| Component | Where | Notes |
|---|---|---|
| `Section`, `SectionHead`, `PageHeader`, `Container` | `components/ui` | Tones: plain, tint, surface, night |
| `ButtonLink`, `.cv-btn` (primary, secondary, ghost, inverse) | `components/ui`, CSS | 44px minimum height |
| `ArrowLink` | `components/ui` | External links announce "(opens in a new tab)" |
| `StatusTag`, `Tag` | `components/ui` | live / conditional / planned / caution / sample / up / down |
| `Callout` | `components/ui` | info, caution, critical, neutral; icon plus text, never colour alone |
| `Figure`, `SourceList`, `PageToc`, `EcgRule` | `components/ui` | Plate captions, source links, contents bar, ECG rule |
| `Icon` | `components/ui/Icon.tsx` | One 24px line set; decorative unless titled |
| Form controls `.cv-input`, `.cv-select`, `.cv-input-unit`, `.cv-field-error` | CSS | 48px controls; error icon plus text |
| Tabs `.cv-tabs`, `.cv-tab` | CSS + ResultsView | WAI-ARIA tabs, roving tab index |
| Tables `.cv-table-wrap`, `.cv-table` | CSS | Scroll horizontally inside their wrapper only |
| Timeline, link list, skeleton, empty state `.cv-state` | CSS | |
| `PageSkeleton` | `components/ui` | Loading state for request-time routes |
| `CoronarySchematic` | `components/anatomy` | Hand-drawn, labelled, "not to scale" |

## Data visualisation

* **Probability**: a large figure plus a neutral 0–100% track with a marker. No bands, no colour ramps, no cut-off;
  the caption says so.
* **Contributions**: a diverging bar chart around a centre axis, red right (towards CAD present), blue left (towards
  CAD absent), sorted by size. Every row also states its value and direction in text for screen readers.
* **Evaluation**: tables, with ranges as secondary lines and limits in the same row.

## Motion

Three durations (150, 250, 450ms) and one easing curve. Motion is used for entrance of the hero copy, growth of
contribution bars and hover feedback only. `prefers-reduced-motion: reduce` sets every duration to zero. No
animation libraries ship (V1 used framer-motion, a transition loader and smooth scrolling on every route).

## Responsive behaviour

Mobile-first. Breakpoints are content-driven: header disclosure below 960px, splits from 1024px, the assessment
rail becomes a sticky sidebar from 1024px and a horizontal step scroller below. Verified at 320, 360, 390, 414, 600,
768, 1024, 1280, 1440 and 1920px (see 11).
