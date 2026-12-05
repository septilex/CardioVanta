# 07 · Future: interactive 3D heart anatomy

**Status: planned, not built.** Nothing in V2 renders 3D, and no route exists for it. The site lists it under
*Planned · not built*.

## Two different capabilities

| | Generic educational model | Personalised anatomical representation |
|---|---|---|
| What it shows | A typical heart and its coronary arteries, labelled | One person's actual anatomy |
| Data needed | A licensed, anatomically reviewed 3D model | Validated imaging (for example CT coronary angiography) and a validated reconstruction method |
| Can CardioVanta's model provide it? | Not needed | **No.** Thirteen tabular inputs and a CAD probability contain no anatomical information. |
| Regulatory weight | Education | Likely a medical device function |

Rule: **a CAD probability must never be used to alter, colour, highlight or "personalise" any anatomical view.**
Showing a narrowed LAD because a probability is high would invent anatomy.

## What V2 prepares

* `src/components/anatomy/CoronarySchematic.tsx`: a static, labelled 2D schematic on `/learn`, with its labels as
  data (`CORONARY_LABELS`). The same label IDs (`aorta`, `lm`, `lad`, `lcx`, `rca`, `pulmonary`) are intended to
  drive hotspots in a future 3D view, so the educational text stays shared.
* Domain boundary (06): anatomy owns static assets and labels, reads no user data.
* Performance rule (11): the rendering engine must load only on its own route.

## Proposed architecture (when built)

| Concern | Plan |
|---|---|
| Route | `/anatomy` (top-level), linked from Learn; no navigation entry until it works |
| Rendering | WebGL via a maintained library (three.js / react-three-fiber), loaded with `next/dynamic` and `ssr: false` on that route only |
| Assets | glTF/GLB with Draco compression, versioned under `public/anatomy/<model>@<version>/`, licence and source recorded in a manifest |
| Interaction | Orbit, zoom, structure selection; every 3D interaction mirrored by a keyboard-accessible list of structures |
| Fallback | The 2D schematic and text for no-WebGL, reduced-motion and screen-reader users |
| Content | Each label reviewed by a clinician before release; reviewer and date stored with the label data |
| Personalisation | Out of scope unless a validated imaging pipeline exists and its regulatory status is resolved |

## Prerequisites before any release

1. A 3D model with a licence that allows public use, and its provenance recorded.
2. Clinical review of every label and explanation.
3. Accessibility: the full content available without the canvas.
4. A performance budget on mid-range phones (first interaction under 3s on 4G), measured.
