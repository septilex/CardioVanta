# Heart Explorer performance: baseline

Measured on 2026-12-18 at commit `94624c4` (plus the measuring overlay), before any fix. All runs use **Brave**, as requested.

## Machine

| | |
| --- | --- |
| CPU | Intel Core i5-11400H, 6 cores, 8 GB RAM |
| GPU | NVIDIA GeForce RTX 3050 Laptop and Intel UHD Graphics. Brave runs the Explorer on the **RTX 3050**; it can be forced onto the Intel chip, which is what a laptop without a second GPU has |
| Screen | 1920 x 1080 at 144 Hz, 100% scaling, `devicePixelRatio` 1 |
| Browser | Brave (Chromium 159), hardware acceleration on |
| Window | 1440 x 900 unless stated; the heart's canvas is 682 x 810 |

The screen refreshes 144 times a second, so a perfectly smooth animation here reads about 143 FPS.

## How it was measured

`measure.mjs` drives a normal, visible Brave window with a temporary profile. It counts WebGL calls, React commits (through React's DevTools hook, which works in a production build), long tasks, frame times and the browser's own click-to-paint time. `film.mjs` and `nav.mjs` record the frames that were really painted. `?perf=1` shows the live overlay. The brief's "section slider" does not exist on this page, so step 8 is replaced by 20 quick clicks, to look for leaks.

"FPS while moving" counts only frames in which the heart was being redrawn. When nothing moves nothing is drawn.

## Production build, 1440 x 900, RTX 3050

| Interaction | FPS while moving | Worst frame ms | Tasks >50 ms | Longest ms | Click to paint ms | React commits | Draw calls | Triangles | Shaders built | Requests |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1. Load until the heart shows | 0.8 | 3478.6 | 6 | 3027 | n/a | 10 | 189 | 1.82 M | 33 | 50 |
| 2. Idle 5 s | n/a | 13.7 | 0 | 0 | n/a | 0 | 0 | 0.00 M | 0 | 0 |
| 3. Orbit by drag | 138.6 | 27.8 | 0 | 0 | 16 | 1 | 189 | 1.82 M | 0 | 0 |
| 4. Hover | 140.8 | 34.8 | 0 | 0 | n/a | 2 | 189 | 1.82 M | 0 | 0 |
| 5. Five sidebar items | 45.7 | 520.7 | 11 | 525 | 216-432 | 20 | 192 | 1.84 M | 3 | 5 |
| 6. Select, Isolate, back | 59.1 | 2742.6 | 4 | 2741 | 168, 2776, 16 | 16 | 192 | 1.83 M | 14 | 2 |
| 7. Outside, Inside, Cut, Outside (first use) | 108.2 | 472.1 | 5 | 472 | 184, 40, 32 | 12 | 388 | 3.66 M | 3 | 1 |
| 7b. The same again | 113.7 | 472.1 | 3 | 473 | 32, 40, 40 | 12 | 388 | 3.66 M | 0 | 0 |
| 20 quick clicks | 99 | 215.3 | 21 | 200 | 72-240 | 23 | 192 | 1.84 M | 0 | 20 |

## Production build, Intel UHD

| Interaction | FPS while moving | Worst frame ms | Tasks >50 ms | Longest ms | Click to paint ms | React commits | Draw calls | Triangles | Shaders built | Requests |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1. Load until the heart shows | 1.7 | 2229 | 3 | 1916 | n/a | 10 | 189 | 1.82 M | 33 | 50 |
| 2. Idle 5 s | n/a | 7.3 | 0 | 0 | n/a | 0 | 0 | 0.00 M | 0 | 0 |
| 3. Orbit by drag | 41.3 | 76.3 | 0 | 0 | 72 | 1 | 189 | 1.82 M | 0 | 0 |
| 4. Hover | 45.8 | 27.9 | 0 | 0 | n/a | 2 | 189 | 1.82 M | 0 | 0 |
| 5. Five sidebar items | 22.2 | 416.7 | 15 | 415 | 208-368 | 20 | 192 | 1.84 M | 3 | 5 |
| 6. Select, Isolate, back | 15.3 | 2027.5 | 8 | 2029 | 264, 2048, 24 | 16 | 192 | 1.83 M | 14 | 2 |
| 7. Outside, Inside, Cut, Outside (first use) | 15.6 | 652.6 | 7 | 655 | 304, 168, 184 | 12 | 388 | 3.66 M | 3 | 1 |
| 7b. The same again | 16.4 | 645.9 | 6 | 647 | 152, 160, 168 | 12 | 388 | 3.66 M | 0 | 0 |
| 20 quick clicks | 21.9 | 354 | 53 | 350 | 128-320 | 67 | 192 | 1.88 M | 0 | 20 |

## Production build, 1920 x 960, RTX 3050

| Interaction | FPS while moving | Worst frame ms | Tasks >50 ms | Longest ms | Click to paint ms | React commits | Draw calls | Triangles | Shaders built | Requests |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1. Load until the heart shows | 1.3 | 1944.2 | 3 | 1644 | n/a | 9 | 189 | 1.82 M | 33 | 50 |
| 2. Idle 5 s | n/a | 7.4 | 0 | 0 | n/a | 0 | 0 | 0.00 M | 0 | 0 |
| 3. Orbit by drag | 144 | 20.8 | 0 | 0 | 24 | 1 | 189 | 1.82 M | 0 | 0 |
| 4. Hover | 136.8 | 27.8 | 0 | 0 | n/a | 2 | 189 | 1.82 M | 0 | 0 |
| 5. Five sidebar items | 61.3 | 395.8 | 11 | 396 | 144-336 | 20 | 192 | 1.84 M | 3 | 5 |
| 6. Select, Isolate, back | 76.3 | 1708.1 | 5 | 1712 | 208, 1728 | 16 | 192 | 1.83 M | 14 | 2 |
| 7. Outside, Inside, Cut, Outside (first use) | 96.5 | 777.7 | 5 | 779 | 232, 40, 40 | 12 | 388 | 3.66 M | 3 | 1 |
| 7b. The same again | 103.2 | 777.6 | 3 | 778 | 40, 40, 40 | 12 | 388 | 3.66 M | 0 | 0 |
| 20 quick clicks | 99.5 | 215.3 | 21 | 190 | 80-224 | 23 | 192 | 1.84 M | 0 | 20 |

## Dev mode, 1440 x 900, RTX 3050

| Interaction | FPS while moving | Worst frame ms | Tasks >50 ms | Longest ms | Click to paint ms | React commits | Draw calls | Triangles | Shaders built | Requests |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1. Load until the heart shows | 1.7 | 2048.5 | 4 | 1706 | n/a | 17 | 189 | 1.82 M | 38 | 49 |
| 2. Idle 5 s | n/a | 7.1 | 0 | 0 | n/a | 0 | 0 | 0.00 M | 0 | 0 |
| 3. Orbit by drag | 143.5 | 20.9 | 0 | 0 | 24 | 1 | 189 | 1.82 M | 0 | 0 |
| 4. Hover | 140.3 | 27.8 | 0 | 0 | n/a | 2 | 189 | 1.82 M | 0 | 0 |
| 5. Five sidebar items | 59.4 | 368 | 11 | 371 | 160-352 | 20 | 192 | 1.84 M | 3 | 5 |
| 6. Select, Isolate, back | 79.6 | 1708.1 | 5 | 1699 | 208, 1728, 24 | 16 | 192 | 1.83 M | 14 | 2 |
| 7. Outside, Inside, Cut, Outside (first use) | 107.5 | 444.3 | 5 | 447 | 256, 56, 48 | 12 | 388 | 3.66 M | 3 | 1 |
| 7b. The same again | 114.4 | 444.4 | 3 | 445 | 48, 48, 48 | 12 | 388 | 3.66 M | 0 | 0 |
| 20 quick clicks | 99 | 201.4 | 21 | 192 | 88-216 | 23 | 192 | 1.84 M | 0 | 20 |

Dev mode is not noticeably slower than production: the lag is in the viewer, not in the dev tools.

## Memory

Over 20 quick clicks the heap stays at 49 MB, with 97 geometries, 15 textures and 31 shader programs. Nothing leaks.

## Distortion, reproduced

| What you see | When | Evidence |
| --- | --- | --- |
| The heart **turns inside out**: walls vanish and the muscles inside show through | The first frames of Isolate, frozen on screen for up to 2 s the first time | [before-isolate.webp](screens/before-isolate.webp), first picture |
| The heart **disappears**, and some frames are **stretched by up to 24%** | While the side menu slides open or shut (moving the mouse to the left edge is enough), and during any window resize | [before-side-menu.webp](screens/before-side-menu.webp), [before-resize.webp](screens/before-resize.webp) |
| The heart stays **cropped** at the sides | After the side menu opens in Inside or Cut | The camera is not fitted to the new shape |
| The heart **snaps shut and is sliced open again** | Switching chamber in Inside | [before-switch-chamber.webp](screens/before-switch-chamber.webp), 211 to 545 ms |
| **White and pink specks** float over the surface | While a cut opens or closes | [before-selected-lift-and-specks.webp](screens/before-selected-lift-and-specks.webp), right |
| A selected ventricle **swallows its own coronary branches**, and fat pokes through it | At rest, whenever a chamber is selected | Same picture, left |

The Performance traces (about 270 MB) are not in the repository; `measure.mjs --traces <folder>` makes them again.
