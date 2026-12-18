# Unified Heart Explorer: Slice 1 checklist

Branch `feature/explorer-redesign`, route `/explorer`, port 3420. Screenshots are in [screens/](screens/).
Status: **Working**, **Partial** or **Not done**.

## Layout (Step 2)

| Item | Status | Notes | Screenshot |
|---|---|---|---|
| Premium dark medical interface | Working | Dark theme, red accent, glass labels | `after-desktop-01-landing.jpg` |
| Top navigation | Working | Explore is active. Learn, Cases and AI Assistant are disabled, with a Soon badge and a note on click. Assessment link on the right | `after-desktop-12-soon.jpg` |
| Left anatomical sidebar | Working | Overview, Chambers, Valves, Vessels, Interior, Conduction, Layers. Blood Flow and Relations are marked Soon. Includes the View Controls legend | `after-desktop-01-landing.jpg` |
| Large central 3D heart | Working | About 690 px wide at 1440 px | `after-desktop-01-landing.jpg` |
| Anatomical labels | Working | Seven labels are placed from the visible pixels of each structure. The size threshold scales with the viewer, so all seven, including the Aorta, appear at 390 px. Labels hide while the heart moves | `review-mobile-01-landing.jpg` |
| Selection highlight | Working | Outline plus a red label that follows the structure, with a note when it is hidden behind others | `after-desktop-02-select-lv.jpg` |
| Right information panel | Working | Breadcrumbs, title, description with source, mode tabs, stage card, info tabs | `after-desktop-02-select-lv.jpg` |
| Thumbnail strip | Working | 97 thumbnails rendered from this model, filtered by sidebar section | `after-desktop-03-inspect-lv.jpg` |
| Search | Working | Matches name, id and category; ranks chambers and valves first. Arrow keys, Enter and `/` work. A picked result is framed: the camera turns toward its side of the heart. If it still cannot be seen, a notice offers Inspect | `review-desktop-03-search-coronary-sinus.jpg` |
| Hidden or cut-away selection | Working | A selected structure that is hidden, outside the view or not on the current cut gets a notice. The notice offers Inspect it, plus Turn to it or Show in whole heart. The label carries a short "hidden" / "not on this cut" tag | `review-desktop-02-interior-pick.jpg`, `review-desktop-10-cut-search-unseen.jpg` |
| Breadcrumbs | Working | Heart / section / structure. Each step is clickable | `after-desktop-02-select-lv.jpg` |
| Share | Working | Copies a link with `?s=<structure>`. Opening that link selects the structure | n/a |
| Full screen | Working | Shown only where the browser allows full screen | n/a |
| Bookmark | Not done | Hidden. Needs accounts or saved state, which this slice does not have | n/a |
| Responsive layout | Partial | Works at 1440, 1360, 1100 and 390 px with no horizontal scroll. On phones the section links, Assessment, the section arrows and a touch-gesture hint stay visible, and scrolling rows fade at an edge with more. The Next.js dev badge still overlaps on mobile (dev only) | `review-mobile-01-landing.jpg` |
| One canonical heart | Working | `/explorer` loads only the v3 GLB. The model tabs and v2 animation note are gone. The old components and v1/v2 assets stay in the repo, unchanged | `before-desktop-01-landing.jpg` vs `after-desktop-01-landing.jpg` |

## Functional features (Step 3)

| Item | Status | Notes | Screenshot |
|---|---|---|---|
| Whole-heart 3D view | Working | Rotate, pan, zoom, reset | `after-desktop-01-landing.jpg` |
| Structure selection | Working | From the model, labels, strip, search or Relations chips. Selecting on a hidden layer turns that layer on | `after-desktop-02-select-lv.jpg` |
| Inspect / isolate | Working | Button, double-click or Enter. Other structures fade. On a phone the page scrolls back to the model | `after-desktop-03-inspect-lv.jpg`, `after-mobile-04-inspect-lv.jpg` |
| Return to whole heart | Working | "Whole heart" button on the model, "Return to whole heart" in the panel, and Escape | `after-desktop-04-back.jpg` |
| Cross-Section: four-chamber, short-axis, valve plane | Working | All three cuts work, and structures on a cut can be selected. The camera is fitted to what each cut leaves, at the viewer's aspect, so the whole section is in view on desktop and phone. Nothing is hidden: vessel openings and remaining geometry defects show as they are | `review-desktop-08-cut-short-axis.jpg`, `review-mobile-08-cut-short-axis.jpg` |
| Select another structure in a cut | Working | Model click selected the septum; label click selected the RV | `after-desktop-07-cross-click.jpg`, `after-desktop-08-cross-label-rv.jpg` |
| Overview tab | Partial | Description for 53 of 97 structures; the other 44 say "Description pending". The septum has a fuller CardioVanta-worded explanation. Anatomical facts (type, shape source) are kept apart from a separate "Model geometry" box (mesh wall thickness, mesh neighbours), which is labelled as not physiological | `review-desktop-04-lv-overview.jpg`, `review-desktop-06-septum.jpg` |
| Anatomy tab | Working | Shape provenance, display corrections and references from the manifest | n/a |
| Blood Supply tab | Not done | Shows "pending". No cleared source yet (see PROGRESS.md, licence) | n/a |
| Mesh proximity tab (was Relations) | Working | Mesh surfaces within 0.5 mm in this model, as clickable chips. Stated as mesh proximity, not established anatomical relationships | `review-desktop-05-lv-proximity.jpg` |
| Clinical Relevance tab | Not done | Shows "pending", for the same reason as Blood Supply | n/a |
| Coming-soon states | Working | (Slice 1; Internal View now works) Internal View, Blood Flow and Relations modes, the two sidebar sections and three side cards are all labelled Coming soon. None pretends to work | `after-desktop-12-soon.jpg` |
| Layers (fat, coronary, conduction, pericardium) | Working | Switches in the Layers section | n/a |

## Design space kept (Step 4)

| Item | Status | Notes |
|---|---|---|
| Internal View | Done in Slice 2 | Opens each of the four chambers and shows its parts alone. See [PROGRESS.md](PROGRESS.md) |
| Blood Flow | Not done | Mode tab, sidebar entry and side card reserved |
| Relations view in 3D | Not done | Mode tab reserved. Contacts data is already in place (`contactsOf`) |
| Epicardium / myocardium / endocardium | Not done | "Wall layers" card reserved. Needs separate wall meshes or cut-face shading on the same ids |
| Layered anatomy viewer | Partial | Layer switches exist for fat, coronary, conduction and pericardium |
| Cardiac pumping animation | Not done | "Cardiac motion" card reserved. The v3 heart has no motion yet; the old v2 animation is not reused |

## Verification (Step 5)

| Item | Status | Notes |
|---|---|---|
| 1440 px desktop journey | Working | Open, select LV, Inspect, return, Cross-Section, select another structure. 7 labels placed, page width 1440 px |
| Mobile 390×844 journey | Working | Same journey; page width 390 px |
| Before/after screenshots | Working | `screens/before-*` (old Explorer) and `screens/after-*` |
| Typecheck, lint, tests | Working | `tsc` clean apart from the known Prisma errors. ESLint clean on changed files. 20 suites pass, including the new `unifiedExplorerContent.test.ts` |
