# Unified Heart Explorer: Slice 1 progress

Worktree `CardioVanta-heart-anatomy-v3`, branch `feature/explorer-redesign`, dev server on port 3420. Nothing has been pushed, merged or deployed.
Item-by-item status is in [CHECKLIST.md](CHECKLIST.md).

## Step 0: earlier work protected

- The defect fixes are committed as `3db4ec2` on `feature/heart-anatomy-v3`.
- Defects 2, 3 and 4 are recorded as Partial in [../heart-anatomy-v3/FIXES.md](../heart-anatomy-v3/FIXES.md).
- The four genuine vessel openings are kept: descending aorta, right and left pulmonary arteries, left superior pulmonary vein.
- The papillary naming is verified: `-a` is posteromedial and `-b` is anterolateral, measured as the angle from the septum.
- Backup branch: `backup/heart-anatomy-v3-fixes-2026-12-14`.
- `next-env.d.ts` is still modified and has not been committed.

## Step 1: first-time-user findings (old Explorer)

Tested with real mouse input at 1440×900 and 390×844 before reading the code. Screenshots: `screens/before-*`.

1. **Four model tabs.** Anatomy v3, Realism heart, Realism v1 and HRA donor heart, plus a note that animation is on the v2 model. A first-time user cannot tell which heart is "the" heart.
2. **A 97-item list grouped by build layer.** It was grouped as "Layer 1…12", in a narrow scrolling column, with technical names.
3. **Selections that cannot be seen.** Picking from the list could select a structure hidden behind others. Inspect was not explained. Selecting during a cut was confusing.
4. **Very sensitive controls.** A short drag turned the heart about 90°, and four wheel ticks zoomed very close. Layer and cut buttons looked alike, and the cuts were not explained.
5. **Information panel.** Provenance text outweighed the description. "Clear selection" and "Back to whole heart" duplicated each other. The icon sidebar had no labels. The "Start Assessment" button was unrelated.
6. **Mobile.** Controls covered about half the model. Inspect information scrolled the model away.

How Slice 1 addresses each:

1. One heart, with no switching.
2. Anatomical sections and a thumbnail strip, plus search.
3. Labels are placed only on visible structures. The selected label says when its structure is hidden. Inspect is a named button.
4. Controls are labelled and the cuts have pictures and descriptions. The rotation speed itself is unchanged in this slice.
5. Description first, provenance in the Anatomy tab, and one return action.
6. Mobile stacks the model above the panel and scrolls back to the model for Inspect and cuts.

## What was built

| Part | File |
|---|---|
| Route | `src/app/explorer/page.tsx` renders `UnifiedExplorer` only |
| Interface | `src/app/explorer/unified/UnifiedExplorer.tsx`, `unified.css` |
| 3D viewport and labels | `src/app/explorer/unified/CanonicalViewport.tsx` |
| Navigation and content model | `src/app/explorer/unified/content.ts` |
| Measured contacts | `src/content/anatomy/heart-anatomy-v3.contacts.json` (made by `tools/heart-anatomy-v3/explorer/contacts.py`) |
| Thumbnails | `public/explorer/thumbs/` (made by `tools/heart-anatomy-v3/explorer/thumbs.mjs` and `shrink_thumbs.py`) |
| Engine additions | `onView(moving)` callback; `locate(ids)` returns each structure's visible point from the ID-pick pass |
| Test | `__tests__/unifiedExplorerContent.test.ts` |

Everything uses the v3 manifest's structure ids: sections, labels, the strip, search, contacts, thumbnails and the `?s=` deep link.

The old `HeartExplorer` components and the v1/v2 assets are untouched. They are still covered by their tests and are no longer reachable from `/explorer`.

## Content and licence: needs your decision

- **OpenStax.** 38 existing v3 descriptions cite OpenStax *Anatomy and Physiology 2e* as "CC BY 4.0". When checked during this slice, the OpenStax pages state **CC BY-NC-SA 4.0**. They also say the book may not be ingested into generative AI offerings without OpenStax's written permission.
  - For now, the new interface drops the "(CC BY 4.0)" suffix from the displayed citation.
  - No new OpenStax text was added.
  - Blood Supply and Clinical Relevance show "pending" instead.
  - Options: keep the descriptions under BY-NC-SA terms, replace them, or seek permission.
- **Visible Heart Lab atlas.** 15 descriptions cite it. Its licence has not been confirmed.
- **The other 44 structures** have no description and show "Description pending".

## Step 4: design space kept

- Internal View, Blood Flow and Relations are reserved as mode tabs. Blood Flow and Relations are also reserved in the sidebar.
- Wall layers, Blood flow context and Cardiac motion are reserved as side cards.
- Each is labelled Coming soon and does nothing else.
- They can be built on the same heart and ids:
  - Internal View can use `inspect` plus a chamber camera.
  - The Relations view can use `contactsOf`.
  - Wall layers need meshes or cut-face shading keyed to the chamber ids.
  - Motion would be authored for the v3 GLB. The v2 animation is not reused.

## Verification

- **Desktop journey at 1440×900:** open, select LV, Inspect, return, Cross-Section (four-chamber and short-axis), select another structure (septum by model click, RV by label), Relations tab, search "mitral", and a Coming-soon tab. No console errors. No horizontal overflow.
- **Mobile journey at 390×844:** the same journey. Page width is 390 px.
- **Checks:** `tsc` clean except the known Prisma errors. ESLint is clean on changed files. Jest passes: the heart suites, navigation, page and the new content test.

## Known gaps

- Labels for small or distant structures are left out (fewer than 900 px). On a phone this drops the Aorta label.
- The short-axis cut is framed too close, and the heart is cropped on narrow viewports.
- The sidebar highlights the section being browsed, not the section of the selected structure.
- Rotation and zoom sensitivity are unchanged from the old Explorer.
- Bookmark is not built.
