# 3D Heart Explorer model: source, licence and changes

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
`asset.extras`.

## Changes made (CC BY 4.0 requires these to be indicated)

`scripts/explorer/build_heart_asset.py` makes these changes and nothing else:

1. Keeps only the 31 structures listed in `src/content/anatomy/heart-male.v1.json`. Original mesh and node names
   are kept, and each node records its source file and mesh in `extras`.
2. Moves the model so the centre of the four chambers is at the origin. Nothing is rotated or scaled; the offset
   is recorded in the manifest (`asset.sourceOffsetM`).
3. Removes zero-area triangles and the vertices they leave unused, and rebuilds zero-length normals from the
   adjacent faces. This affects the right atrium, the superior vena cava and the left coronary artery. The shape
   does not change.
4. Drops the source vertex colours (all white) and the single source material; the viewer assigns its own
   colours.

## What is left out, and why

- **Circumflex artery**: the male v1.2 source has no circumflex mesh. It is not drawn or approximated.
- **Left marginal branch**: present in the source, but its parent (the circumflex) is not, so it sits about
  28 mm from the left coronary artery. Showing it would misrepresent the anatomy.
- **Valves, papillary muscles and the interventricular septum**: present in the source, but enclosed by the
  closed chamber walls. They need a cut-away view, which this version does not have.
- **Descending aorta, the abdominal inferior vena cava and all other body vessels**: outside the heart region.

The left coronary main stem and the right coronary artery end about 2.1 mm and 2.6 mm short of the aortic wall in
the source. The Explorer notes this rather than closing the gap.

## Review status

The source objects were reviewed by the people named above as part of the HRA release. The selection, naming,
grouping and changes made for CardioVanta have **not** been reviewed by a qualified anatomist. The Explorer is an
illustration of one reference body; it is not a patient model and not for diagnosis.

## Rebuilding

```sh
python scripts/explorer/build_heart_asset.py --source-dir <folder outside the repo> --download
```

The build needs Python 3.9+ and numpy. It stops if a source hash does not match, if an expected left/right,
upper/lower or front/back relation between structures fails, or if a vessel junction is open wider than its
limit.
