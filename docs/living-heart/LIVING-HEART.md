# Living heart · delivery log

**Stage 1 · Anatomy review.** [Read the report](STAGE-1.md) and [compare the measurements](#stage-1-measurements). The revised setup uses the open checkout on local `main`. No worktree, backup tag, push, merge, deployment or Jest run.

[Outside](comparisons/outside.jpg) · [Surface details](comparisons/details.jpg) · [Inside](comparisons/inside.jpg) · [Cut](comparisons/cuts.jpg) · [Valves](comparisons/valves.jpg) · [Selected LV](comparisons/selected.jpg)

[Read the audit](AUDIT.md) · [Sources and licences](../heart-anatomy-v3/SOURCES.md) · [Full-page selected LV](before/selected-lv.png) · [All original captures](before/) · [Camera records](before/cameras.json)

## Changes

| Step | Local commit subject | Contents |
| --- | --- | --- |
| 0 · `40c5e4e` | Audit | Recorded the current model, views, valve and chamber checks, rendering limits, animation proposal, sources and performance. |
| 1 · `885637b` | Valve geometry | Fit nonplanar hinges, branching chord fans and three-part semilunar closures. |
| 1 · `1a62db0` | Chamber geometry | Seal wall boundaries, reshape atria and pulmonary arch, repair LV roots. |
| 1 · `a35ad79` | Exterior | Join great-vessel surfaces, shape coronary vessels, recess groove fat and record sources. |
| 1 · `8c367d0` | Section surfaces | Sample wall linings, tint thin edges and blend pulmonary venous entries. |
| 1 · `b429ea8` | First export | Package separate meshes and update contacts, visibility and drawing data. |
| 1 · `a78a7ad` | Review corrections | Keep fat outside the atrial blood pools, verify each chord insertion and refresh provenance. |
| 1 · `388ce2d` | Selection timing | Wait for the lift to settle before reading back a label point for tree selections in the studio. |
| 1 · Review package | Comparison sheets | Record cameras, source links, counts, performance and remaining limitations. |

**Local history.** The Stage 0 bundle on `9ee54dd` matched the working files exactly. Its original commit `40c5e4e` is now on local main. The measurements and screenshots below through “Stage 0 observations” are the original baseline.

## Before set

These five sheets contain the 16 requested views and four extra surface close-ups. The full-page reference is separate. Stage 0 establishes the before state. The comparisons at the top of this log cover Stage 1. The heart remains still.

| Sheet | Views |
| --- | --- |
| [Outside](sheets/outside.jpg) | Front, front left, left, back, front right, right |
| [Surface details](sheets/details.jpg) | Auricle and anterior vein entries, anterior groove, crux, posterior atrium |
| [Inside](sheets/inside.jpg) | RA, LA, RV and LV presets |
| [Cut](sheets/cuts.jpg) | Four-chamber and short-axis presets |
| [Valves](sheets/valves.jpg) | Mitral, tricuspid, aortic and pulmonary with neighbouring meshes suppressed for inspection |

![Outside reference sheet](sheets/outside.jpg)

## Performance

[Existing measurement script](../explorer-performance/measure.mjs) against the local production build of `/explorer?perf=1`, headed Brave, RTX 3050 Laptop GPU via D3D11, DPR 1. Desktop was 1440 × 900 with a 682 × 810 canvas. The phone-size check used 390 × 844 with a 390 × 652 canvas on the **same laptop GPU**. It does not measure a physical phone. Both runs drew zero frames in five idle seconds.

[Desktop results](desktop.json) · [Phone-size results](phone.json) · [Historical baseline](../explorer-performance/BASELINE.md) · [Original diagnosis](../explorer-performance/DIAGNOSIS.md) · [D2 counts](../explorer-redesign/PHASE-D2.md)

| Stage | Before | After | Finding |
| --- | --- | --- | --- |
| 0 · audit | Current production build on `9ee54dd` | Same runtime, documentation only | No changed runtime to benchmark. Use the measurements below for subsequent stages. |

The historical results predate the lag fixes. They show context, not a performance gain caused by this audit. The fresh run is the comparison point. FPS covers drawn motion. Times are milliseconds. Click samples use the script's browser event timing threshold of 16 ms. Missing samples do not imply zero latency.

| Workload | Historical 1440 | Current 1440 | Current 390 |
| --- | ---: | ---: | ---: |
| First heart visible, ms | 5,865 | 3,672 | 3,316 |
| Idle frames drawn | 0 | 0 | 0 |
| Orbit FPS | 138.6 | **143.7** | **144.0** |
| Orbit p95 / worst, ms | 7.2 / 27.8 | 7.0 / 13.8 | 7.0 / 7.1 |
| Orbit event to paint, ms | 16 | 16 | 24 |
| Hover FPS / worst, ms | 140.8 / 34.8 | 136.8 / 20.8 | 140.3 / 13.9 |
| Tree selection FPS / worst, ms | 45.7 / 520.7 | 134.4 / 48.4 | Omitted |
| Tree selection clicks, ms | 432, 224, 336, 216, 264 | 64, 24, 40, 32, 24 | Omitted |
| Inspect FPS / worst, ms | 59.1 / 2,742.6 | 132.5 / 159.7 | Omitted |
| Inspect clicks, ms | 168, 2,776, 16 | 56, 24 | Omitted |
| First mode changes, ms | 184, 40, 32 | 64, 16, 16 | 56, 16, 16 |
| Repeated mode changes, ms | 32, 40, 40 | 16, 16, 16 | 24, 16, 16 |
| Repeated selections FPS / worst, ms | 99.0 / 215.3 | 141.0 / 27.8 | Omitted |

The phone-size subset covered load, idle, orbit, hover and both mode sequences. Orbit reaches the 144 Hz target. Inspect still has a desktop outlier of 159.7 ms. The first mode switch peaks at 55.6 ms on desktop and 90.4 ms at phone size. A single run gives a baseline, not a guarantee for every interaction. Compare matched future runs for both frame time and click-to-paint within 10%. Preserve zero idle draws and verify hidden playback when introduced.

## Asset and render budget

[Shipped GLB](../../public/models/explorer/heart-anatomy-v3.glb) · SHA-256 `108bc83d845d0bfbfefb8d7e6fcbfc34de6882be958c3e6f1519df2892099c32` · Meshopt compression · 103 IDs, meshes and primitives · 497,190 vertices · no animation data.

| Measure | Before and after Stage 0 | Budget | Available |
| --- | ---: | ---: | ---: |
| Model triangles | 982,225 | 1,100,000 | 117,775 |
| GLB plus animation, bytes | 12,662,312 | 18,000,000 | 5,337,688 |

The decoded index lengths and sum of the D2 per-structure rows agree. The D2 headline reads 982,258, which is 33 higher. Rendered triangles below include repeated passes such as shadows and stencil work. They are separate from model size.

### Per-view work

I reused the WebGL probe from the measurement script for eight alternating 0.7° camera steps per preset at the capture settings. All eight samples agreed in each view. [Raw pairs](before/cameras.json) are recorded as calls and triangles. Pose, culling, selection and clipping affect these numbers. The timed desktop and phone orbit medians both match the Outside count. The mixed mode-switch median is unsuitable as a per-view baseline.

| Unselected view | D2 calls / triangles | Current calls | Current triangles per frame | Maximum calls at +10% |
| --- | ---: | ---: | ---: | ---: |
| Outside | 145 / 1,657,336 | 145 | 1,657,336 | 159 |
| Inside RA | — | 286 | 2,834,438 | 314 |
| Inside LA | — | 283 | 2,923,406 | 311 |
| Inside RV | — | 277 | 3,035,728 | 304 |
| Inside LV | 295 / 3,056,543 | 293 | 3,049,990 | 322 |
| Cut four-chamber | 246 / 2,890,738 | 243 | 2,882,814 | 267 |
| Cut short-axis | — | 177 | 2,496,806 | 194 |

## Stage 0 observations

- The right atrium exceeds the ten-heart height range. The right auricle looks flat, and the left pulmonary artery takes a long high course.
- Vessels have uniform tubular stretches and abrupt crossings. The coronary sinus has a hard elbow. Fat has two pits, a bare crux and uneven margins. Several great-vessel and pulmonary venous joins show seams.
- The LV wall has a long pocket. The tricuspid ring intrudes across the opening, mitral chord groups divide by leaflet, and pulmonary cusps leave gaps. No chamber has an independently sealed blood volume.
- Cut walls lack readable layers. Some exposed slices resemble floating scraps. The [audit](AUDIT.md) distinguishes the descending aorta slice from a loose mesh and lists uncertain findings.
- Motion and flow were deferred to the later stages.

## Stage 1 measurements

The [final GLB](../../public/models/explorer/heart-anatomy-v3.glb) has SHA-256 `b99f36d341892da41b4f12aa29671a19f52012b50ed7288eff78937b080906a5`. The drawing, view and contact records identify this export. Decoding it gives 103 distinct named meshes matching all original IDs. It loads still. The model and its Blender pipeline are local changes on main.

| Measure | Stage 0 | Stage 1 | Limit |
| --- | ---: | ---: | ---: |
| Decoded vertices | 497,190 | 493,034 | — |
| Decoded triangles | 982,225 | 970,170 | 1,100,000 |
| Meshopt GLB, bytes | 12,662,312 | 11,581,636 | — |
| Additional wall map, bytes | 0 | 553,327 | — |
| Model and map, bytes | 12,662,312 | 12,134,963 | 18,000,000 |

The [attachment report](stage-1/attachments.txt) uses Blender's triangle count for the old model, 33 higher than the decoded count. Both the terminal coronary sinus and anterior veins still reach the right atrium. Their sampled clearances are 0.02 mm and 0.06 mm respectively. The checker flagged a 99th-percentile edge stretch of about 1.50 on the right coronary artery. This is a local edge-length comparison, independent of the attachment result. The [Stage 1 report](STAGE-1.md) covers the measurements, references and reproduction steps.

### Stage 1 performance

The [desktop](stage-1/desktop.json) and [phone-size](stage-1/phone.json) measurements used the production build, Brave, the same RTX 3050 laptop and the Stage 0 viewport sizes. The phone-size run tests the smaller layout on this GPU. Physical mobile performance remains unmeasured. Each cell shows Stage 0 → Stage 1.

| Metric | Desktop 1440 × 900 | Phone size 390 × 844 |
| --- | --- | --- |
| First heart visible, ms | 3,672 → 2,993 | 3,316 → 2,978 |
| Idle draws over five seconds | 0 → 0 | 0 → 0 |
| Orbit FPS | 143.7 → 144.0 | 144.0 → 139.7 |
| Orbit p95 frame time, ms | 7.0 → 7.0 | 7.0 → 7.1 |
| Hover FPS | 136.8 → 140.4 | 140.3 → 140.4 |
| Orbit click, ms | 16 → 16 | 24 → 16 |
| Tree selection clicks, ms | 64/24/40/32/24 → 64/16/16/16 | Omitted |
| Inspect clicks, ms | 56/24 → 40/24 | Omitted |
| First mode changes, ms | 64/16/16 → 48/16/16 | 56/16/16 → 56/16/16 |
| Repeated mode changes, ms | 16/16/16 → 16/16/16 | 24/16/16 → 16/16/16 |
| All recorded clicks, median / p95 in ms | 24/64 → 16/48 | 16/56 → 16/56 |

The script records click durations at or above 16 ms in 8 ms increments. Only four of five desktop tree clicks cleared that threshold. The pooled values use nearest ranks across 34 → 33 desktop samples and 7 → 7 phone-size samples. Before the label change the first inspection click took 64–72 ms. It measured 56 ms [in isolation](stage-1/settled-inspect.json) and 40 ms in the final desktop sequence. All 20 rapid selections measured 16 ms. The renderer now waits until the selected part settles to calculate its label point for tree selections. A direct click on the model still uses the surface point hit.

The 10% limit holds for p95 moving frame time in every workload and for aggregate click latency. Some **worst individual frames** exceeded that margin. Desktop first mode change peaked at 69.5 ms versus 55.6 ms, and the repeat sequence peaked at 27.8 ms versus 20.9 ms. Phone-size orbit peaked at 20.9 ms versus 7.1 ms, with zero frames above 33 ms. First mode change there peaked at 83.3 ms versus 90.4 ms. These timings do not establish a strict maximum per frame.

### Stage 1 draw calls

[Matched cameras and raw samples](stage-1/cameras.json) include all rendering passes. The largest increase was 6.1% inside the right ventricle. All seven presets stayed within the 10% draw-call allowance.

| View | Stage 0 calls | Stage 1 calls | Stage 1 triangles drawn per frame |
| --- | ---: | ---: | ---: |
| Outside | 145 | 149 | 1,582,168 |
| Inside RA | 286 | 289 | 2,824,071 |
| Inside LA | 283 | 277 | 2,769,578 |
| Inside RV | 277 | 294 | 3,089,305 |
| Inside LV | 293 | 294 | 2,898,377 |
| Cut four-chamber | 243 | 241 | 2,688,322 |
| Cut short-axis | 177 | 177 | 2,210,674 |

### Visual review and limits

I reviewed all 21 final views in the six comparison sheets. The yellow patch that entered the left atrium during the first pass is gone. The pulmonary vein and caval entries still show faint transitions, the pulmonary root has a rough edge in some views and the coronary sinus bend remains visible. The remaining narrow LV cleft is beside the free papillary head. The chord fans look regular and a clipping plane can cut across their tips. The three wall bands are deliberately enlarged for readability and can form small loops where a section grazes a surface. The crescent above the four-chamber view is a section of descending aorta.

The aortic cusp B, aortic nodules, SA node and AV node occupy fewer than 40 pixels in the standard interior and cut views. Use Isolate for these. The thin tissue margins use colour shading. Optical transmission, clinical review and dynamic closure have not been validated. The four sealed construction casts still need muscle exclusions for particle flow. Stage 1 ends with the static model for review.
