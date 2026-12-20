# Living heart · delivery log

**Stage 0 is ready for review.** The model and application remain at `9ee54dde16d6a3cb47278f73c9f7978612315e56` on local `main`. The revised setup uses the open checkout directly. No worktree, backup tag, push, merge or deployment. No Jest run.

[Read the audit](AUDIT.md) · [Sources and licences](../heart-anatomy-v3/SOURCES.md) · [Full-page selected LV](before/selected-lv.png) · [All original captures](before/) · [Camera records](before/cameras.json)

## Changes

| Step | Local commit subject | Contents |
| --- | --- | --- |
| 0 · 20 Dec 2026 | `docs(explorer): audit the living heart baseline` | Recorded the current model, views, valve and chamber checks, rendering limits, animation proposal, sources and performance. |

**Local history.** This session could write the documents but Git could not create `.git/index.lock`. The Stage 0 commit is packaged in the local, Git-ignored `assets-source/work/living-heart-stage-0.bundle` with the base above as its prerequisite. The working files remain in this checkout. The branch pointer has not advanced.

## Before set

These five sheets contain the 16 requested views and four extra surface close-ups. The full-page reference is separate. Stage 0 establishes the before state only. No new after image or beat recording exists.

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

## Still visible and unresolved

- The right atrium exceeds the ten-heart height range. The right auricle looks flat, and the left pulmonary artery takes a long high course.
- Vessels have uniform tubular stretches and abrupt crossings. The coronary sinus has a hard elbow. Fat has two pits, a bare crux and uneven margins. Several great-vessel and pulmonary venous joins show seams.
- The LV wall has a long pocket. The tricuspid ring intrudes across the opening, mitral chord groups divide by leaflet, and pulmonary cusps leave gaps. No chamber has an independently sealed blood volume.
- Cut walls lack readable layers. Some exposed slices resemble floating scraps. The [audit](AUDIT.md) distinguishes the descending aorta slice from a loose mesh and lists uncertain findings.
- No motion or blood flow has been authored. The cost estimates are prospective. Review Stage 0 before beginning anatomy changes.
