# Heart anatomy v3: report (in progress)

- Port 3400: `CardioVanta-heart-realism` (realism v1, branch `feature/heart-realism-male`).
- Port 3410: `CardioVanta-heart-realism-refinement` (realism v2).
- v3 folder: `C:\AntiGravity Projects\CardioVanta-heart-anatomy-v3` (branch `feature/heart-anatomy-v3`, from `a0e5d9d`).
- v3 command: `node node_modules/next/dist/bin/next dev -H 127.0.0.1 -p 3420`.
- v3 URL: http://127.0.0.1:3420/explorer?model=anatomy-v3 (not viewable yet).

## Status

- **Step 1 done.** Base selected: BodyParts3D v4.0 heart, CC BY 4.0. See [ASSET-SHORTLIST.md](ASSET-SHORTLIST.md).
- **Blocked at Step 2.** Blender is not installed. It is not on PATH, and it is not in Program Files, Steam, `%LOCALAPPDATA%\Programs`, Chocolatey or Scoop. Gap structures cannot be modelled properly without it, so nothing has been integrated yet and every layer is unattempted.
- Backup ref: `backup/heart-anatomy-v3-base-2026-12-13` = `a0e5d9d`.
