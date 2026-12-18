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
- **Visible Heart Lab atlas.** 15 descriptions quote it. The atlas page footer reads "© 2026 Regents of the University of Minnesota. All rights reserved." No licence or terms of use is linked, so these quotes are not covered by an open licence either.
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

## Final review fixes

These are targeted corrections from the Slice 1 review. The interface was not redesigned; no anatomy and no modes were added.

**Mobile**
- The label size threshold now scales with the viewer. All seven overview labels, including the Aorta, appear at 390×844.
- The selected-structure label is capped to the viewer's width and kept on one line, ending in an ellipsis if needed. The long hidden-structure text moved into a notice that fits the viewer. Nothing runs past the left edge.
- Sideways scrolling rows fade at any edge with more content: top links, sections, modes, info tabs and the strip. The section row also gets arrows on phones.
- Nothing important is hidden on phones any more. The top links (Explore, and Learn, Cases and AI Assistant marked Soon) and Assessment stay visible, and a touch-gesture hint replaces the mouse legend.

**Cross-Section**
- The cut camera is fitted to what the cut leaves. It measures the kept half of every shown structure along the camera's own axes and backs off until that fits the viewer at its aspect. The whole short-axis section now fits on desktop and phone.
- Only the camera changed. Vessel openings and remaining geometry defects show as before.

**Search and selection**
- A search pick turns the camera toward the structure's side of the heart and frames it with some context. This is never further out than the whole-heart view.
- If the selected structure is hidden, outside the view or not on the current cut, a notice says so. It offers Inspect it, plus Turn to it, or Show in whole heart when a cut is active. The label carries a short "hidden" / "not on this cut" tag. Nothing is selected silently.

**Anatomical content**
- **Septum.** The interventricular septum now has a fuller explanation in CardioVanta's own words. It covers the muscular and membranous parts, why it is thicker than the interatrial septum, that it is normally closed after it forms, and ventricular septal defect.
  - Each fact was checked on Wikipedia (Interventricular septum) and OpenStax 19.1. No sentence is copied.
  - The panel says "CardioVanta summary; facts checked on …". Every other description still says "Quoted from …".
  - The claim that the conduction bundle runs through the septum was not confirmed on either page, so it is left out.
- **Model geometry.** Mesh wall thickness and mesh neighbours now sit in a separate "Model geometry" box. It states that these describe the teaching mesh, not physiological or clinical values.
- **Mesh proximity.** The Relations tab is renamed "Mesh proximity". It states that it shows mesh surfaces within 0.5 mm, not established anatomical relationships.

**Build pipeline**
- `references.json` gained the Wikipedia source and a `wording` field.
- `manifest.mjs` now writes `descriptionWording` and `descriptionSources`. The manifest was regenerated from the unchanged work GLB (same SHA-256 `fced255b4b82…`). Only the septum entry differs.

Screenshots: `screens/review-desktop-*` and `screens/review-mobile-*`.

## Project history (checked before this pass)

```
* (this commit) fix(explorer): Slice 1 review fixes          (feature/explorer-redesign)
* b486d77      docs(explorer): Slice 1 checklist, progress, before/after screenshots
* c7de8a6      feat(explorer): unified Heart Explorer on the one canonical v3 heart
* 3db4ec2      fix(heart-anatomy-v3): defect fixes …       (feature/heart-anatomy-v3, backup/heart-anatomy-v3-fixes-2026-12-14)
* 888b87a      docs(heart-anatomy-v3): checklist, sources, report and review screenshots
* 46f5c8b      feat(heart-anatomy-v3): constructed structures for layers 1, 2 and 5-12, cited descriptions
```

- `feature/explorer-redesign` was branched from `3db4ec2`, so the Session 1 fixes are in its history unchanged. `git merge-base --is-ancestor 3db4ec2 HEAD` confirms this.
- Between `3db4ec2` and the two Slice 1 commits, the GLB, the v3 manifest and the Blender scripts are identical. The only engine change is the additive `onView` and `locate`.
- Nothing was merged, rebased, reset, cherry-picked or pushed.
- `next-env.d.ts` is modified in the working tree and has never been committed. Next.js rewrote its two type imports from `./.next/types/…` to `./.next/dev/types/…` when the dev server ran.

## Known gaps

- Labels for structures covering a very small part of the viewer are still left out.
- Search framing turns toward the structure's side of the heart. Internal structures stay hidden behind the walls, so the notice offers Inspect.
- The sidebar highlights the section being browsed. A search pick moves it to the structure's section; a model click does not.
- Rotation and zoom sensitivity are unchanged from the old Explorer.
- Bookmark is not built.
- The Next.js dev badge overlaps the mobile layout in development only.

# Ivory rebuild, Phase 1 (15 December 2026)

The dark interface is gone from `/explorer`. The page now follows the approved ivory and burgundy design inside the website's own shell (`AppShell`: sidebar, header, breadcrumb). Screenshots: `screens/ivory-*`; before and after side by side in `screens/ivory-before-after-desktop.jpg` and `-mobile.jpg`.

Recovery: branch `backup/explorer-dark-ui-2026-12-15` at `6b9534a`.

## Heart

- The same single v3 model. The GLB, manifest and Blender output are unchanged.
- "Anatomy Atelier" was not found at this point. The link was supplied later; see Slice 2 below.
- The viewer has a light-page look (`ViewerOptions.stage`): brighter exposure, gentler dimming, a warm highlight and outline on the selection, and a thinner ghost. The dark look stays the default for the old component.
- New viewer action: `turn(degrees)`, used by Rotate.

## What works and what is marked

| Works | Marked "Coming soon" |
|---|---|
| Rotate, Zoom, Isolate, Cut (3 planes), Layers (4), Reset, full screen | Live Heart and Heart Rate (shows no number) |
| Exterior View, Cross-Section | Internal View, Wall Layers, Blood Flow |
| Inside the Heart card (opens the four-chamber cut) | Cardiac Cycle, Blood Flow and Heart Wall Layers cards |
| Search and six categories that list all 97 structures once each | Epicardium, myocardium and endocardium as separate layers |

## Information panel

- `facts.ts` holds CardioVanta's own wording, with facts checked on NCI SEER Training and NHLBI pages (US National Institutes of Health), cited under each entry.
- The design reference shows a left ventricular wall thickness in millimetres. Those pages do not give one, so the panel says only "Thick muscle".
- Structures without an entry keep the manifest's cited description or say it is pending.
- Removed: the Blood Supply and Clinical Relevance tabs, which were empty. Provenance, model geometry and mesh proximity moved to "About this part of the model".

## Checks

- Desktop 1280, 1440, 1672 and 1920 wide, tablet 820, phone 390: no sideways overflow.
- Every control exercised in Chrome on port 3420; site navigation to Assessment Studio and back, and the other routes, still load.
- Jest: 575 passed. Three suites cannot start because the Prisma client is not generated on this machine.
- Not run: a production build.

# Slice 2: complete internal anatomy (15 December 2026)

Details, gap list and known flaws: [../heart-anatomy-v3/INTERIOR.md](../heart-anatomy-v3/INTERIOR.md). Still one heart; nothing pushed, merged or deployed.

- **Anatomy Atelier** (https://github.com/thebuggeddev/anatomy): its surface relief and colour were used at this point. Removed on 18 December 2026; see the end of this page.
- **Interior rebuilt:** chordae, atrial septum with fossa and limbus, trabeculae, pectinates, moderator and septal bands, semilunar annuli, fat, great artery walls.
- **Internal View works.** Choose a chamber at the top and a part at the bottom. Escape returns from a part to the chamber; the cross returns to the whole heart. The "Inside the Heart" card opens the left ventricle.
- Wall Layers, Blood Flow and Live Heart are still marked "Coming soon".
- Recovery branch: `backup/heart-anatomy-v3-pre-slice2-2026-12-14`.

# Phase D1: exterior heart (15 December 2026)

Same 99 structures with a reshaped exterior: [PHASE-D1.md](PHASE-D1.md). D2 (fat and coronary vessels) followed.

# Phase D2: fat and coronary vessels (17 December 2026)

Even dark-red muscle, ear-shaped auricles, fat built from the grooves, continuous coronary artery and vein trees, and small fixes: [PHASE-D2.md](PHASE-D2.md). Now 103 structures, 984,352 triangles, 12.7 MB. Waiting for review.

# Own surface maps (18 December 2026)

The six Anatomy Atelier maps, their scripts and their credit are removed. The fat, great vessels and chamber lining now use maps from CardioVanta's own generator, `tools/heart-realism/textures.mjs`.
