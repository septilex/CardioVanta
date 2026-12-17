# Heart anatomy v3: asset and licence ledger

Every third-party asset is listed here. Downloads live in `assets-source/`, which is git-ignored.

| Asset | Licence | Status | Attribution | URL |
|---|---|---|---|---|
| BodyParts3D v4.0, isa tree OBJ (`isa_BP3D_4.0_obj_99.zip`), heart and great-vessel parts listed in `tools/heart-anatomy-v3/bp3d-heart-parts.json` | CC BY 4.0 (licence page updated 2025-02-27; the OBJ headers still cite older terms, which the current licence page supersedes) | **Selected base** | "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International" | https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html |
| Z-Anatomy `CardioVascular41.fbx` | CC BY-SA 4.0 | Evaluated only, **not incorporated** (no approval requested, because it adds nothing over BodyParts3D for the heart) | n/a | https://github.com/LluisV/Z-Anatomy |
| HRA male heart (`heart-male.016ff701e8.glb`, already in repo) | CC BY 4.0 (see `docs/heart-realism/SOURCES.md`) | Not used in v3; remains the v1 and v2 basis | as existing | https://humanatlas.io |
| Anatomy Atelier by thebuggeddev, `heart.glb`, commit `8c0e6f3` | No licence file. Used with the creator's direct permission, as stated by the project owner | Surface relief and colour only (six `atelier-*.webp` maps); **no geometry**. The file is one closed shell with no interior, apparently AI-generated (its mesh and material carry the Tripo generator's names) | "Surface texture from Anatomy Atelier by thebuggeddev, used with permission" (shown in the Explorer footer) | https://github.com/thebuggeddev/anatomy |

**Change in Phase D2 (15 December 2026):** the two Atelier muscle maps carry creases and yellow-green patches, and the two vessel maps carry long streaks. On the unified heart they are no longer used on the ventricles, the atria or the venae cavae, which now use CardioVanta's own `endo-normal` map at low strength and no colour map. The six files themselves are unchanged (other tissues and the cut faces still use them).

**BodyParts3D licence re-checked (Phase D2):** CC Attribution 4.0 International on https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html (last updated 2025/02/27, checked 15 December 2026); version used 4.0 OBJ. The D2 coronary arteries and veins follow its vessel centrelines.

**Phase D2 anatomy references** (auricles, fat, coronary arteries and veins) are listed with links in `docs/explorer-redesign/PHASE-D2.md`.

**To do before CardioVanta goes public:** written permission from the Anatomy Atelier owner is needed. The repository has no licence file, and no written copy of the spoken permission is kept.

**To do on publication:** notify the Anatomy Atelier creator when CardioVanta is published on Vercel.

No paid asset has been bought. No CC BY-SA, NC or editorial asset is incorporated.

## Measurements only

| Source | Licence | Used for | Link |
| --- | --- | --- | --- |
| Rodero et al., *Virtual cohort of adult healthy four-chamber heart meshes from CT images*, Zenodo | CC BY 4.0 | averaged outer proportions (`tools/heart-anatomy-v3/ct/healthy-shape.json`); none of its geometry is in the model | https://doi.org/10.5281/zenodo.4590294 |

## Reference texts (descriptions and construction)

Read on 2026-12-13. Panel descriptions are verbatim excerpts of at most 125 characters, listed per structure in
`tools/heart-anatomy-v3/references.json`. Structures without an excerpt show "Description pending". No text or images
from these pages are bundled beyond those excerpts.

| Reference | Licence | Used for | URL |
|---|---|---|---|
| OpenStax, *Anatomy and Physiology 2e*, 19.1 Heart Anatomy | CC BY 4.0 | descriptions (chambers, septa, valves, great vessels, trabeculae, moderator band, cardiac skeleton, pericardium, ligamentum arteriosum) | https://openstax.org/books/anatomy-and-physiology-2e/pages/19-1-heart-anatomy |
| OpenStax, *Anatomy and Physiology 2e*, 19.2 Cardiac Muscle and Electrical Activity | CC BY 4.0 | conduction system descriptions and the schematic placement | https://openstax.org/books/anatomy-and-physiology-2e/pages/19-2-cardiac-muscle-and-electrical-activity |
| Visible Heart Lab, University of Minnesota, *Atlas of Human Cardiac Anatomy* (16 pages: fossa ovalis, crista terminalis, right and left atrial appendages, IVC and coronary sinus ostia, moderator band, RVOT, RV and LV papillary muscles, pulmonary vein ostia, mitral, aortic, pulmonary and tricuspid valves, interatrial and interventricular septa) | no open licence stated; only short attributed quotations are used, no images or geometry | descriptions and placement | https://www.vhlab.umn.edu/atlas/ |
| Innerbody, interactive heart page | All rights reserved | factual check of structure names only (chambers, valves, chordae, septa); nothing quoted, copied or traced | https://www.innerbody.com/image/card01.html |

The VHL triangle-of-Koch page returned HTTP 404 on 2026-12-13, so the tendon of Todaro and the triangle of Koch have no
reference here. NCBI StatPearls pages could not be read (they returned a captcha) and are not cited.

## Tools

| Tool | Licence | Use | Where |
|---|---|---|---|
| Blender 5.2.5 LTS, Windows portable ZIP (sha256 matched the official `.sha256`) | GPL-3.0-or-later (the tool only; models made with it are not covered) | all modelling and the glTF export (meshopt compression) | `C:\Tools\Blender-5.2.5\blender.exe`, outside the repository; not in Git |

