// Builds the CardioVanta realism heart (heart-male-realism-v1) from the served HRA heart.
//   node --max-old-space-size=6000 tools/heart-realism/build.mjs [--fresh]
// Voxel stages are cached in tools/heart-realism/.cache, keyed by their parameters. The build is deterministic.
import { buildAll } from "./assemble.mjs";

await buildAll();
