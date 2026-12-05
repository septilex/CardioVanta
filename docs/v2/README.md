# CardioVanta V2

The authoritative description of the V2 platform: what was built, what was kept, what the architecture is prepared
for, and what is explicitly deferred. Every statement describes code on the `codex/cardiovanta-v2-reboot` branch.

## Status vocabulary

Every capability in these documents carries exactly one of these labels.

| Label | Meaning |
|---|---|
| **Implemented in V2** | New in this reboot, built and tested. |
| **Existing, preserved** | Already worked before V2; behaviour kept, presentation redesigned where noted. |
| **Prepared for later** | Architecture, domain boundaries or route space set aside; no working feature. |
| **Explicitly deferred** | Not built, not prepared beyond a written plan; must not be presented as available. |

The same distinction is visible on the site: `src/domain/platform.ts` labels every capability *Live*, *When enabled*
(existing, switched on per deployment) or *Planned · not built*.

## Documents

| # | Document | Covers |
|---|---|---|
| 01 | [Audit](01-audit.md) | The V1 baseline: what existed, what worked, what was stale, what to keep or retire |
| 02 | [Product vision, users and journeys](02-product-vision.md) | Scope, target users, the journeys the site serves |
| 03 | [Information architecture](03-information-architecture.md) | Route map, navigation, page anatomy |
| 04 | [Design system](04-design-system.md) | Tokens, typography, components, motion, measured contrast |
| 05 | [Frontend architecture](05-frontend-architecture.md) | Folder structure, server/client boundaries, state, data access |
| 06 | [Backend integration and domain boundaries](06-backend-and-domains.md) | APIs consumed, data ownership, module boundaries |
| 07 | [Future: 3D heart anatomy](07-future-3d-heart.md) | Plan and prerequisites (not built) |
| 08 | [Future: global cardiovascular intelligence](08-future-global-intelligence.md) | Plan and prerequisites (not built) |
| 09 | [Future: research assistant (RAG)](09-future-research-assistant.md) | Plan and prerequisites (not built) |
| 10 | [Privacy, clinical safety and deployment](10-privacy-safety-deployment.md) | What is stored, safety language, how it ships |
| 11 | [Performance and accessibility](11-performance-accessibility.md) | Budgets, measurements, WCAG 2.2 AA results and gaps |
| 12 | [Migration, verification and maintenance](12-migration-and-verification.md) | What changed, how it was verified, how to maintain it |

## One-paragraph summary

V2 replaces three unrelated page shells and about 8,000 lines of route-specific CSS with one design system ("Clinical
Atlas") and one application shell, rebuilds every route on it, and reorganises the product into Assessment, Model,
Research, Learn and About. The assessment now starts empty, marks synthetic sample values as such through to the
result, and adds a review step. Facts about the served model are read from the registered artifact, so the site can
no longer describe a model the API does not serve. Pages that do not need interactivity are server components; the
decorative animation libraries were removed. The prediction API, model, calibration, contract and every backend
behaviour are unchanged.
