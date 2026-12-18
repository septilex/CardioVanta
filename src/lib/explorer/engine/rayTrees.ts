/**
 * A bounding volume hierarchy per mesh (three-mesh-bvh), so a ray tests a handful of triangles instead of the whole
 * model: finding a label's anchor point fires dozens of rays, which took up to half a second per click without it.
 * The trees are built in short slices after the heart is on screen; until a mesh has its tree it is tested the slow way.
 * The geometry itself is not touched (`indirect` keeps its triangle order).
 */
import type { Mesh } from "three";
import { CENTER, MeshBVH, acceleratedRaycast } from "three-mesh-bvh";

/** Longest stretch of building (ms) before the browser gets a turn; one large mesh can take a little longer. */
const SLICE_MS = 6;

export async function growRayTrees(meshes: readonly Mesh[], stopped: () => boolean): Promise<void> {
  let until = performance.now() + SLICE_MS;
  for (const mesh of meshes) {
    if (performance.now() > until) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      until = performance.now() + SLICE_MS;
    }
    if (stopped()) return;
    mesh.geometry.boundsTree = new MeshBVH(mesh.geometry, { indirect: true, strategy: CENTER });
    mesh.raycast = acceleratedRaycast;
  }
}
