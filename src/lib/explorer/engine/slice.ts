/**
 * Exact plane section of a closed triangle mesh: the loops where the plane cuts the surface, measured on the CPU.
 *
 * The section view (section.ts) draws its cut face on the GPU with a stencil test; this measures the same cut from the
 * geometry itself, so the view can say what the cut shows and tests can check the drawn face against it. Nothing here
 * changes the mesh.
 *
 * Each crossing is identified by the mesh edge it lies on, and each triangle that straddles the plane links the two
 * crossings on its edges. On a closed, consistently wound surface every crossed edge belongs to exactly two such
 * triangles, so the links form closed loops. With outward winding, the loops come out oriented so that solid regions
 * have positive area and holes negative area in the right-handed basis (u, v, n), n being the plane normal pointing to
 * the kept side. The same construction as scripts/explorer/lv_section_axis.py.
 */

export interface SliceResult {
  /** Closed loops found. */
  loops: number;
  /** Loops enclosing solid (positive area). */
  solids: number;
  /** Loops enclosing holes (negative area). */
  holes: number;
  /** Net solid area of the cut (solids minus holes), in squared model units. */
  solidArea: number;
  /** Total area of the holes, in squared model units. */
  holeArea: number;
  /** Crossings that did not close into a loop; always 0 for a closed manifold. */
  openEnds: number;
  /** A point inside the largest solid region's material, near the middle of its wall (model units), or null. */
  insidePoint: [number, number, number] | null;
}

type Vec3 = readonly [number, number, number];

/** A right-handed basis (u, v) for the plane with unit normal n (same choice as the Python script). */
export function planeBasis(n: Vec3): [Vec3, Vec3] {
  const a: Vec3 = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  let u: [number, number, number] = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
  const length = Math.hypot(...u);
  u = [u[0] / length, u[1] / length, u[2] / length];
  const v: Vec3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  return [u, v];
}

/**
 * Cuts the mesh with the plane n.x + constant = 0 (n a unit vector; the kept side is where n.x + constant >= 0).
 * `index` may be null for non-indexed geometry.
 */
export function sliceMesh(
  positions: ArrayLike<number>,
  index: ArrayLike<number> | null,
  normal: Vec3,
  constant: number
): SliceResult {
  const vertexCount = positions.length / 3;
  const side = new Float64Array(vertexCount);
  for (let i = 0; i < vertexCount; i++) {
    const s = normal[0] * positions[3 * i] + normal[1] * positions[3 * i + 1] + normal[2] * positions[3 * i + 2] + constant;
    // A vertex exactly on the plane counts as just on the kept side, so no edge is crossed at a vertex.
    side[i] = Math.abs(s) < 1e-12 ? 1e-12 : s;
  }
  const triangleCount = index ? index.length / 3 : vertexCount / 3;
  const vertex = (t: number, k: number) => (index ? index[3 * t + k] : 3 * t + k);
  const key = (a: number, b: number) => (a < b ? a * vertexCount + b : b * vertexCount + a);
  const next = new Map<number, number>();
  const points = new Map<number, [number, number, number]>();
  for (let t = 0; t < triangleCount; t++) {
    const a0 = vertex(t, 0);
    const a1 = vertex(t, 1);
    const a2 = vertex(t, 2);
    const s0 = side[a0] > 0;
    if (s0 === side[a1] > 0 && s0 === side[a2] > 0) continue;
    const crossings: { k: number; up: boolean }[] = [];
    const corners = [a0, a1, a2];
    for (let e = 0; e < 3; e++) {
      const a = corners[e];
      const b = corners[(e + 1) % 3];
      if (side[a] > 0 === side[b] > 0) continue;
      const k = key(a, b);
      if (!points.has(k)) {
        const f = side[a] / (side[a] - side[b]);
        points.set(k, [
          positions[3 * a] + f * (positions[3 * b] - positions[3 * a]),
          positions[3 * a + 1] + f * (positions[3 * b + 1] - positions[3 * a + 1]),
          positions[3 * a + 2] + f * (positions[3 * b + 2] - positions[3 * a + 2]),
        ]);
      }
      crossings.push({ k, up: side[a] > 0 });
    }
    const [first, second] = crossings;
    if (first.up) next.set(first.k, second.k);
    else next.set(second.k, first.k);
  }

  const [u, v] = planeBasis(normal);
  const project = (p: Vec3): [number, number] => [
    p[0] * u[0] + p[1] * u[1] + p[2] * u[2],
    p[0] * v[0] + p[1] * v[1] + p[2] * v[2],
  ];
  const used = new Set<number>();
  let loops = 0;
  let solids = 0;
  let holes = 0;
  let solidArea = 0;
  let holeArea = 0;
  let openEnds = 0;
  let largest: { area: number; loop: [number, number][] } | null = null;
  const holeLoops: [number, number][][] = [];
  for (const start of next.keys()) {
    if (used.has(start)) continue;
    const loop: [number, number][] = [];
    let k: number | undefined = start;
    while (k !== undefined && !used.has(k)) {
      used.add(k);
      loop.push(project(points.get(k)!));
      k = next.get(k);
    }
    if (k === undefined) {
      openEnds += 1;
      continue;
    }
    let area = 0;
    for (let i = 0; i < loop.length; i++) {
      const [x0, y0] = loop[i];
      const [x1, y1] = loop[(i + 1) % loop.length];
      area += x0 * y1 - x1 * y0;
    }
    area /= 2;
    loops += 1;
    if (area > 0) {
      solids += 1;
      solidArea += area;
      if (!largest || area > largest.area) largest = { area, loop };
    } else {
      holes += 1;
      holeArea -= area;
      holeLoops.push(loop);
    }
  }
  return {
    loops,
    solids,
    holes,
    solidArea: solidArea - holeArea,
    holeArea,
    openEnds,
    insidePoint: largest ? inside(largest.loop, holeLoops, u, v, normal, constant) : null,
  };
}

/**
 * A point in the material of a solid region: along a ray from the region's outer boundary toward its centroid, the
 * middle of the first stretch that is inside the outer loop and outside every hole. Returned in model coordinates.
 */
function inside(
  outer: [number, number][],
  holes: [number, number][][],
  u: Vec3,
  v: Vec3,
  normal: Vec3,
  constant: number
): [number, number, number] | null {
  let cx = 0;
  let cy = 0;
  for (const [x, y] of outer) {
    cx += x;
    cy += y;
  }
  cx /= outer.length;
  cy /= outer.length;
  const contains = (loop: [number, number][], x: number, y: number) => {
    let inside = false;
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const [xi, yi] = loop[i];
      const [xj, yj] = loop[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const solidAt = (x: number, y: number) => contains(outer, x, y) && !holes.some((hole) => contains(hole, x, y));
  // Try rays from a few boundary points; sample each finely and keep the longest run of solid samples.
  let best: { length: number; x: number; y: number } | null = null;
  for (let r = 0; r < 8; r++) {
    const [bx, by] = outer[Math.floor((r / 8) * outer.length)];
    let runStart = -1;
    const steps = 200;
    for (let i = 1; i <= steps; i++) {
      const f = i / steps;
      const solid = solidAt(bx + (cx - bx) * f, by + (cy - by) * f);
      if (solid && runStart < 0) runStart = i;
      if ((!solid || i === steps) && runStart >= 0) {
        const end = solid ? i : i - 1;
        const length = (end - runStart + 1) * Math.hypot(cx - bx, cy - by) / steps;
        const mid = ((runStart + end) / 2) / steps;
        if (!best || length > best.length) best = { length, x: bx + (cx - bx) * mid, y: by + (cy - by) * mid };
        runStart = -1;
        break;
      }
    }
  }
  if (!best) return null;
  // Back to 3D: the point on the plane with these (u, v) coordinates.
  const w = -constant; // n.x = -constant on the plane
  return [
    best.x * u[0] + best.y * v[0] + w * normal[0],
    best.x * u[1] + best.y * v[1] + w * normal[1],
    best.x * u[2] + best.y * v[2] + w * normal[2],
  ];
}
