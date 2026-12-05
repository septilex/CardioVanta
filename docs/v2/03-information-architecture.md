# 03 · Information architecture

## Route map

| Route | Purpose | Rendering | Status |
|---|---|---|---|
| `/` | Platform home: what it is, capability map, how it works, how to read the number, evidence, roadmap | Static (server component) | Implemented in V2 |
| `/assessment` | Guided 13-input assessment, review and result | Static shell + client feature | Redesigned; prediction API preserved |
| `/model` | Served model: estimate definition, identity, inputs, pipeline, explanations, limits | Static | Implemented in V2 |
| `/learn` | Coronary anatomy, obstructive CAD, diagnosis, the 13 measurements, model limits | Static | Implemented in V2 |
| `/research` | Research hub: overview, evaluation, cohorts, milestones, database (client fetch), limits, sources | Static + client table | Preserved, corrected, redesigned |
| `/research/evaluations` | Research database rendered on the server per request | Dynamic (SSR) | Preserved, redesigned |
| `/research/workspace` | Accounts, imports, feedback review (when enabled) | Static shell + client | Preserved, redesigned |
| `/about` | Purpose, principles, platform status table, technology, roadmap, intended use | Static | Redesigned |
| `/privacy` | Every data flow, what is stored and for how long | Static | Implemented in V2 |
| `/support` | Stripe test-mode support checkout (when enabled) | Static shell + client | Preserved, redesigned |
| `/platform-status` | Live backend and model health | Dynamic (SSR) | Preserved, redesigned |
| any other path | 404 page with a way home | Static | Implemented in V2 |

No route was removed or renamed, so no external link breaks. `/model`, `/learn` and `/privacy` are new.

Results deliberately have no route of their own: a result URL would have to carry or store health data. The result
lives in the assessment's component state and disappears when the page is left (see 10).

## Navigation

* **Header** (every route): brand → `/`; Assessment, Model, Research, Learn, About; "Start assessment" call to
  action (hidden on the assessment itself). The current section is marked with `aria-current="page"`, including
  nested routes (`/research/evaluations` marks Research). Below 960px the sections move into a disclosure menu with
  short descriptions; Escape closes it and returns focus to the button.
* **Footer** (every route): Platform (Assessment, Model, Learn, Platform status), Research (hub, evaluations,
  workspace), Project (About, Privacy, Support, source code), and the intended-use statement.
* **In-page contents bar** on long pages (Model, Learn, Research, About), sticky under the header.
* One source of truth: `src/domain/navigation.ts`. `__tests__/v2-pages.test.tsx` fails if any header, footer or
  capability link points at a route that does not exist.

## Page anatomy

Every content page follows one structure: header band (eyebrow, h1, lede, key facts) → optional contents bar →
sections alternating paper / tint / surface / night tones → footer. Each page has exactly one `h1`, section
headings are `h2`, cards use `h3` (checked across all routes by `scripts/verify_layout.cjs`).

## Space reserved for the future

Planned capabilities have no routes and no placeholder pages. When one is built it gets its own top-level route
(`/anatomy`, `/global`, `/assistant` are the intended names) and a navigation entry only once it works; until then it
appears only in the roadmap, labelled *Planned · not built*.
