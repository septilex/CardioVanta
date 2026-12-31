# 3D Heart Explorer model: source, licence and changes

> **Not in the app any more.** The Explorer has used BodyParts3D since 15 December 2026 ([sources](../heart-anatomy-v3/SOURCES.md)). The older model
> files were removed on 31 December 2026; they are in Git at the tag `coursework-final`. This page stays as the record of their licence.

The model at `public/models/explorer/heart-male.<hash>.glb` is derived from two 3D reference objects in the
Human Reference Atlas (HRA), published by the HuBMAP consortium. Both are licensed under
[Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).

## Sources

| | Heart | Blood vasculature |
|---|---|---|
| Title | 3D Reference Organ for Heart, Male | 3D Reference Organ for Blood Vasculature, Male |
| Version | v1.2 (2022-05-06) | v1.2 (2022-05-06) |
| Creators | Kristen Browne, Heidi Schlehlein | Kristen Browne, Heidi Schlehlein |
| Reviewers of the source object | Shin Lin | Marc Halushka, Shin Lin |
| DOI | https://doi.org/10.48539/HBM373.VSTV.568 | https://doi.org/10.48539/HBM686.LBDQ.998 |
| File | https://cdn.humanatlas.io/hra-releases/v1.2/models/VH_M_Heart.glb | https://cdn.humanatlas.io/hra-releases/v1.2/models/VH_M_Blood_Vasculature.glb |
| SHA-256 | `b1237e7e765178e9357fd2ea7ccf19d55d0bf9ca55e187886635febe28244c70` | `a31ebed6d527b1cff31942e3e50d7c074c30b574337f68c4b89e9c88e4309d0d` |
| Metadata | [3d-vh-m-heart.md](https://github.com/hubmapconsortium/ccf-releases/blob/main/v2.0/markdown/ref-organs/3d-vh-m-heart.md) | [3d-vh-m-blood-vasculature.md](https://github.com/hubmapconsortium/ccf-releases/blob/main/v2.0/markdown/ref-organs/3d-vh-m-blood-vasculature.md) |
| Retrieved | 2026-12-10 | 2026-12-10 |

Both objects were modelled from the Visible Human Male data set (one adult male donor) and share one coordinate
frame, so no registration was needed.

## Required attribution

> Kristen Browne; Heidi Schlehlein. 2022. 3D Reference Organ for Heart, Male v1.2.
> https://doi.org/10.48539/HBM373.VSTV.568. CC BY 4.0.
>
> Kristen Browne; Heidi Schlehlein. 2022. 3D Reference Organ for Blood Vasculature, Male v1.2.
> https://doi.org/10.48539/HBM686.LBDQ.998. CC BY 4.0.
>
> Kristen Browne, Heidi Schlehlein, Bruce W. Herr II, Ellen Quardokus, Andreas Bueckle, Katy Börner. 2022.
> HuBMAP CCF 3D Reference Object Library. https://humanatlas.io/3d-reference-library

The Explorer page shows a short form of this attribution with links, and the model file carries it in
`asset.extras`. The Human Reference Atlas, HuBMAP and the creators do not endorse CardioVanta.

## Derived model

| | Current | Previous (Git history only) |
|---|---|---|
| File | `public/models/explorer/heart-male.016ff701e8.glb` | `public/models/explorer/heart-male.90a8203eb7.glb` |
| SHA-256 | `016ff701e8debcfb448cdc56451264d9f8737db8ff3b48f27a1fc26eb95635ad` | `90a8203eb72fb668e7a33a088560ed01c8754b54aa9abdf3f169908050743519` |
| Size | 3,893,252 bytes | 3,840,124 bytes |
| Structures | 32 (213,195 triangles, 107,486 vertices) | 31 (210,515 triangles, 106,114 vertices) |
| Commits | built in Phase 2B.2-A.2 (branch `feat/explorer-aortic-root`) | added in `ea99c45`, still present in `2e7e065` |

Recover the previous model with `git show 2e7e065:public/models/explorer/heart-male.90a8203eb7.glb > old.glb`.
The manifest lists it under `previousAssets`.

Built on 2026-12-10 with Python 3.12.10 and numpy 2.5.5 (scipy not installed; the build's own nearest-point fallback
was used). The build is deterministic: rebuilding from the pinned sources gives the same bytes (see Rebuilding).

## Changes made (CC BY 4.0 requires these to be indicated)

`scripts/explorer/build_heart_asset.py` makes these changes and nothing else:

1. Keeps only the 32 structures listed in `src/content/anatomy/heart-male.v1.json`. Original mesh and node names
   are kept, and each node records its source file, source mesh, source label and ontology term in `extras`.
2. Moves the model so the centre of the four chambers is at the origin. Nothing is rotated or scaled; the offset
   is recorded in the manifest (`asset.sourceOffsetM`).
3. Removes zero-area triangles and the vertices they leave unused, and rebuilds zero-length normals from the
   adjacent faces. This affects the right atrium, the superior vena cava and the left coronary artery. The shape
   does not change.
4. Drops the source vertex colours (all white) and the single source material; the viewer assigns its own
   colours.
5. Restores the heart object's mesh `VH_M_aortic_valve` unchanged as the selectable structure "Aortic root". Its
   1,372 vertices and 2,680 triangles are the source's, in the source's order; the only change is the whole-model
   offset in item 2 (largest position difference after undoing it: 9.3 × 10⁻¹⁰ m, float32 rounding). Its open rims
   and the two openings in its wall are kept. The build stops if extraction would alter it, and records the source
   fingerprint (`preservedMeshes` in the manifest; `extras.sourceGeometry` in the model file).
6. Shows two structures under a name that differs from the source label. The source labels are kept in the manifest
   (`sourceLabels`, `displayCorrections`), in the model file, and in the Explorer's source details:

   | Source mesh | Source label | Shown as | Why |
   |---|---|---|---|
   | `VH_M_aortic_valve` | aortic valve (UBERON:0002137) | Aortic root | Its geometry covers the aortic-root region between the left ventricle and the ascending aorta; individual cusps are not resolved. |
   | `VH_M_left_anterior_descending_artery` | Anterior descending branch of left pulmonary artery (FMA:8636) | Left anterior descending artery | The source label does not match the vessel's position on the heart. |

## What is left out, and why

- **Circumflex artery**: not represented in this male reference model (no circumflex mesh in the v1.2 heart or
  blood-vasculature files). No replacement geometry has been added. This says nothing about the donor's anatomy.
- **Left marginal branch**: present in the source, but its parent (the circumflex) is not, so it sits about
  28 mm from the left coronary artery. Showing it would misrepresent the anatomy.
- **Mitral, tricuspid and pulmonary valves, papillary muscles and the interventricular septum**: present in the
  source, but enclosed by the closed chamber walls; the papillary-muscle mapping is uncertain and the septum overlaps
  the ventricle walls. They need a cut-away view and review, which this version does not have.
- **Epicardial fat**: not represented in the source model. None has been added.
- **Descending aorta, the abdominal inferior vena cava and all other body vessels**: outside the heart region.

Measured in the source frame by the build (`scripts/explorer/heart-male.v1.build-report.json`): the aortic root
touches the ascending aorta (0.00 mm) and comes within 0.23 mm of the left ventricle; the left coronary main stem and
the right coronary artery end 0.11 mm and 0.14 mm from it (2.10 mm and 2.63 mm from the ascending aorta). Whether the
root's wall openings are the coronary ostia has not been confirmed. No gap is closed or hidden.

The model is a post-mortem reference: its cardiac phase and preservation state are unknown, so wall thickness and
vessel calibre are shown as in the source. Colours are illustrative educational conventions, not the natural tissue
colours of a living heart.

## Review status

The source objects were reviewed by the people named above as part of the HRA release. The selection, naming,
grouping and changes made for CardioVanta have **not** been reviewed by a qualified anatomist. The Explorer is an
illustration of one reference body; it is not a patient model and not for diagnosis.

## Rebuilding

```sh
python scripts/explorer/build_heart_asset.py --source-dir <folder outside the repo> --download
# Rebuild into a temporary folder and compare with the committed model, manifest and report byte for byte:
python scripts/explorer/build_heart_asset.py --source-dir <folder outside the repo> --check
# The same comparison inside the test suite (skipped when HRA_SOURCE_DIR is not set, as in CI):
HRA_SOURCE_DIR=<folder outside the repo> npx jest __tests__/heartAorticRoot.test.ts
```

The build needs Python 3.9+ and numpy. It stops if a source hash does not match, if an expected left/right,
upper/lower or front/back relation between structures fails, if a vessel junction is open wider than its
limit, or if a preserved mesh (the aortic root) would change.
