# Heart Explorer performance: diagnosis

Two things cause most of the lag, and neither is the graphics card: **clicks test every triangle of the model dozens of times**, and **shaders are compiled while you wait**. CPU figures are from the traces behind [BASELINE.md](BASELINE.md).

## Rendering cost

| # | Suspect | Status | Evidence | Plan |
| --- | --- | --- | --- | --- |
| 1 | No pixel-ratio cap | Not the cause here; tightened | `HeartViewerEngine.resize` already capped at 2 and 2.6 million pixels. This screen is at 1 | Cap at 1.5, and 1.25 on phones |
| 2 | Render loop always running | **Ruled out** | Idle for 5 s: 0 draw calls, 0 frames drawn | None |
| 3 | Too many draw calls | **Confirmed** | 189 in Outside, 388 in Inside and Cut | Fixes for 9 and 10 |
| 4 | Expensive materials | **Ruled out** for the features listed | No transmission, thickness or iridescence; sheen is 0. Clearcoat gives the wet look and stays. On the Intel chip pixel shading is 19 of 31 ms a frame, which fix 1 and lower resolution while moving address | Keep the look |
| 5 | Full-screen post-processing | **Ruled out** | Only the selection outline, limited to the selected part's rectangle | None |
| 6 | Shadow maps | **Confirmed**, small | One 1024 map, redrawn every frame: 4 ms of 11 (RTX), 4.5 of 31 (Intel). Needed while turning, because the light rides with the camera; wasted while only colours fade | Redraw only when the light or the shape changed |
| 7 | Textures | **Ruled out** | Small tiling maps, shared by all meshes, with mipmaps | None |
| 8 | Asset size | Not the cause | Drawing all vertices takes 2.6 ms (RTX), 7.2 ms (Intel). Fine parts are mostly the hidden ones (9) | No change to the asset |
| 9 | Interior parts drawn in Outside | **Confirmed** | Checked from 480 camera positions: 36 structures never show, yet cost about 70 draws and 440,000 triangles a frame | Do not draw them in Outside |
| 10 | Clipping and caps on every mesh | **Confirmed** in Inside and Cut | Two counting passes for every mesh, also for those the plane does not touch: 3.66 M triangles. Nothing extra while no cut is shown | Count only the parts the plane crosses |
| 11 | Ghost materials in Inspect | Not a cost problem; see 23 | 59 FPS and up apart from the freeze | Fix the fade, below |

## CPU and React cost

| # | Suspect | Status | Evidence | Plan |
| --- | --- | --- | --- | --- |
| 12 | Raycasting without a hierarchy | **Confirmed, main cause of click lag** | Five sidebar clicks spend 2.4 s in `raycast`. One ray costs about 14 ms, and choosing a label's anchor point fires dozens | `three-mesh-bvh`, stopping at the first hit |
| 13 | React state updated every frame | **Ruled out** | 0 to 1 commits while orbiting, 2 during 3 s of hover | None |
| 14 | Canvas remounting, model reloading | **Ruled out** | No model request and a constant geometry count across all clicks. The only request is the favicon, when the address changes | None |
| 15 | Shaders compiled on first use | **Confirmed, main cause of the freezes** | `getProgramInfoLog` blocks for 2.0 s at load and 1.9 s at the first Isolate (14 programs). `warmGhostShaders` was meant to prevent it but compiled the wrong variants: without the clipping plane, the vertex colours or the material's own cache key, so none was reused | Compile the real variants in the background |
| 16 | Heartbeat on the CPU | Not applicable | This model is static (`animated: false`) | None |
| 17 | Memory leaks | **Ruled out** | Heap and all counts flat over 20 clicks | None |
| 18 | Heavy CSS over the canvas | **Ruled out** | No `backdrop-filter` or large shadow on the page | None |

## Distortion

| # | Suspect | Status | Evidence | Plan |
| --- | --- | --- | --- | --- |
| 19 | Canvas stretching | **Confirmed** | The size was updated one frame late (aspect off by up to 24%) and drawn one frame later still, so the canvas was blank throughout the side menu's slide. The camera was never refitted | Resize and draw before the browser paints; refit the view |
| 20 | Z-fighting | **Ruled out** | Near and far are fitted to the heart (1:1000, 24-bit depth); repeated stills are identical | None |
| 21 | Compression artefacts | **Ruled out** | Positions and normals are stored as full 32-bit floats; only lossless packing is used | None |
| 22 | Simplification artefacts | **Ruled out** for this problem | Nothing is simplified in the browser | None |
| 23 | Animation deforming the heart | **Confirmed**, three ways | (a) The fade to Isolate stops writing depth at once, so far walls paint over near ones. (b) Selecting a chamber moves it 1 to 2 mm outward, through its own vessels. (c) Uncrossed parts leave stray pixels on the cut plane: the specks | Keep depth while fading; no lift on this model; count crossed parts only |
| 24 | Level-of-detail popping | Not applicable | There are no levels | None |
| 25 | Camera transitions | **Confirmed** for switching chamber | Position and target only, eased and interruptible. But the cut restarted from outside the heart each time | Swing the cut plane from one view to the next |
