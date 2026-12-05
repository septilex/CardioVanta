# 11 · Performance and accessibility

## Performance

### Strategy

* Server components by default: every content route ships no route-specific JavaScript.
* Removed from every route: framer-motion, the route-intercepting transition loader, smooth scrolling and ambient
  effects. CSS animation only, disabled under reduced motion.
* Two self-hosted font families (five files, `display: swap`) instead of three; one shared CSS bundle of design
  tokens and components plus small feature CSS.
* The hero illustration is a `next/image` with `priority` and `sizes`, so phones fetch a phone-sized file.
* No route loads code for features it does not use; future 3D and AI modules must load only on their own routes.

### Measured (2026-12-05, local production builds, same machine, same method)

Transfer size of the JavaScript and CSS each route's HTML references, gzipped (`next start`, V1 = `main`
`cf75056`, V2 = this branch):

| Route | V1 JS | V2 JS | Change | V1 CSS | V2 CSS |
|---|---|---|---|---|---|
| `/` | 228.1 KB | 181.9 KB | −20% | 10.5 KB | 7.4 KB |
| `/assessment` | 239.5 KB | 197.7 KB | −17% | 17.2 KB | 10.0 KB |
| `/research` | 209.1 KB | 184.3 KB | −12% | 11.7 KB | 7.4 KB |
| `/about` | 184.5 KB | 181.9 KB | −1% | 11.7 KB | 7.4 KB |
| `/model`, `/learn`, `/privacy` | — | 181.9 KB | new | — | 7.4 KB |

About 180 KB of every route is the shared Next.js and React runtime; V2's content routes add nothing to it.

Paint timing, Chrome headless, 390×844 mobile viewport, no throttling, median of three runs:

| Route | V1 FCP / LCP | V2 FCP / LCP | V1 / V2 long-task blocking |
|---|---|---|---|
| `/` | 456 / 2,088 ms | 412 / 412 ms | 161 / 151 ms |
| `/research` | 448 / 448 ms | 388 / 388 ms | 164 / 144 ms |
| `/assessment` | not measurable (see note) | 392 / 392 ms | — / 147 ms |
| `/model` | — | 404 / 404 ms | — / 143 ms |

V1's home LCP was held back by its entrance animations and splash loader. V1's assessment never reached network idle
without a backend on the comparison port, so it has no figure.

**Limitation.** A run with simulated slow 4G and 4× CPU throttling produced first paints of about 17–19 s for *both*
versions (V2 7–12% faster). Those absolute values are implausible for server-rendered HTML of this size and point to
the local throttling setup, so they are not used as evidence. A Lighthouse or field (RUM) measurement on the deployed
site is still needed.

## Accessibility (target: WCAG 2.2 AA)

### Built in

* Skip link to `<main>`; one `h1` per page; landmark structure (banner, primary nav, main, contentinfo).
* Every form control has a visible label, help text linked by `aria-describedby`, `aria-invalid` and an inline error
  with `role="alert"`; the first invalid field receives focus; validation never relies on colour alone.
* The assessment's step navigation marks `aria-current="step"`; inactive steps are `hidden` (out of the tab order
  and the accessibility tree); moving to a step focuses its heading.
* One `role="status"` region announces readiness, waiting and slow-start messages.
* Result tabs follow the WAI-ARIA tabs pattern (roving tab index, arrows, Home, End); every chart row states its
  value and direction in text.
* Header menu: `aria-expanded`, `aria-controls`, Escape to close with focus returned.
* Visible focus ring (3px blue, 7.24:1); control borders 3.55–3.92:1; all text pairs ≥ 5.2:1 (see 04).
* `prefers-reduced-motion` removes all motion; no content depends on animation.
* External links announce "(opens in a new tab)".

### Verified

`scripts/verify_layout.cjs` (Playwright, Chrome headless) on all 12 routes at 320, 360, 390, 414, 600, 768, 1024,
1280, 1440 and 1920px (120 combinations), with reduced motion: **all passed** for no horizontal overflow, no clipped
text or controls, exactly one `h1`, no image without `alt`, no unnamed link or button, no unlabelled input, and no
target under 24×24px (SC 2.5.8). Jest covers the ARIA behaviour above.

### Known gaps

* No automated rule engine (axe) or manual screen-reader pass was run; neither tool is in the project. Recommended
  before the next release.
* Some targets are between 24 and 44px (footer links, inline arrow links, header links on desktop): AA-compliant
  under SC 2.5.8, below the AAA 44px guideline.
* No dark colour scheme; the light theme meets contrast requirements, but users who prefer dark get light.
* The disabled AI button is visible while AI is off (an existing test requires the honest "unavailable" state).
