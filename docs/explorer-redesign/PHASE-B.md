# Phase B: look development

Materials, lighting and rendering only. The model (`heart-anatomy-v3.glb`), its manifest, the Blender scripts and the page layout are unchanged since `8aceb04`.
The look lives in `src/lib/explorer/engine/realism/studio.ts` and applies only to the v3 heart on the light page; v1 and v2 keep theirs.

Screenshots: [screens/phase-b](screens/phase-b). Before and after use the same camera, size and framing. The dream image is cropped so its heart has a comparable height; its viewing angle is its own.

## Improved

- Muscle: deep red and maroon, mottled, uneven roughness, broken moist highlights instead of varnish.
- Fat: paler at its thickest, muscle-stained at thin margins, with a faint fatty film beside it and along surface vessels. **The film is paint, not measured fat**; it disappears when the fat is hidden or faded.
- Vessels: red aorta and branches, mauve pulmonary arteries, plum venae cavae, red pulmonary veins. Colours are illustrative.
- Light: warm key, soft boxes, gentle rim, ACES filmic tone mapping, ground shadow that follows the heart.
- Cuts: muscle grain and paler bundles (**illustrative, not measured fibre direction**); great-vessel walls no longer look like muscle.

## Needs better geometry (Phase C)

- Overall shape: broad and low, where the dream tapers to an apex; the right atrium is a smooth block.
- Auricles are smooth, without lobes.
- Coronary vessels are short separate pieces that start and stop, not a continuous branching tree.
- Fat is two raised slabs with hard outlines.
- Great vessels: the brachiocephalic trunk ends in a point, the venae cavae are plain cylinders, the upper ends are not open tubes; a visible seam rings the ascending aorta.
- Inside: the fossa ovalis is a white disc, trabeculae are separate strands, a vein wall projects into the left atrium.

## Open rendering issues

- With reduced motion on, the name labels are not placed again after Rotate, so they can point at the wrong structure. Not introduced here.
- Cut edges are slightly jagged, and small fat and vessel cut faces are still flat colours.
- Thumbnails and the cards under the heart still show the old look; they are static pictures made from the model.

## Reproduce

`node tools/heart-anatomy-v3/review/look.mjs <outDir>` then `python tools/heart-anatomy-v3/review/look_sheets.py <before> <after> <dream image> <outDir>`.
