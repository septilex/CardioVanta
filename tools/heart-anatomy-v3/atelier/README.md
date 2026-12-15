# Surface maps from the Anatomy Atelier heart

Source: https://github.com/thebuggeddev/anatomy, commit `8c0e6f3`, `heart.glb` (sha256 starts `ef48b434`).

**Permission.** The repository has no licence file. The CardioVanta project owner states that the creator gave direct permission to use these resources. No written copy is kept here.
**Obligation.** Notify the creator when CardioVanta is published on Vercel.

## What the file is

- One fused surface of 386,597 triangles with colour, normal and roughness textures.
- Its mesh and material are named `tripo_mesh_...` and `tripo_mat_...`, the naming of the Tripo AI 3D generator. The repository does not say how the model was made.
- It is hollow in the sense of a shell: test rays mostly cross it exactly twice. There are no chambers, valves, chordae or separate structures inside.

## What is used

Surface relief and colour variation only, from three clean patches (ventricular muscle, lobulated fat, great vessel). They become six seamless tiles in `public/models/explorer/realism-textures/atelier-*.webp`. None of the mesh is in the CardioVanta heart.

## Steps

Keep the download in a git-ignored folder, for example `assets-source/work/atelier/`.

    node decode.mjs <heart.glb> <decodedDir>
    blender -b --factory-startup --python bake_patches.py -- <decodedDir> <patchDir>
    python -I make_maps.py <patchDir> <repo>/public/models/explorer/realism-textures

The file names carry a content hash, so update the paths in `src/lib/explorer/engine/realism/tissue.ts` if they change.
