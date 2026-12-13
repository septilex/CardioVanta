// Triangle-mesh utilities for the heart-realism pipeline.

/** Vertex neighbour lists (CSR) from an index buffer. */
export function adjacency(vertexCount, index) {
  const sets = Array.from({ length: vertexCount }, () => new Set());
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2];
    sets[a].add(b).add(c);
    sets[b].add(a).add(c);
    sets[c].add(a).add(b);
  }
  const offsets = new Int32Array(vertexCount + 1);
  for (let v = 0; v < vertexCount; v++) offsets[v + 1] = offsets[v] + sets[v].size;
  const list = new Int32Array(offsets[vertexCount]);
  for (let v = 0; v < vertexCount; v++) {
    let o = offsets[v];
    for (const n of sets[v]) list[o++] = n;
  }
  return { offsets, list };
}

/** Taubin (lambda/mu) smoothing: removes surface-nets terracing without shrinking the shape. */
export function taubin(positions, adj, iterations = 10, lambda = 0.5, mu = -0.53, pinned = null) {
  const n = positions.length / 3;
  const tmp = new Float32Array(positions.length);
  const step = (f) => {
    for (let v = 0; v < n; v++) {
      const o0 = adj.offsets[v], o1 = adj.offsets[v + 1];
      if (o1 === o0 || (pinned && pinned[v])) {
        tmp[3 * v] = positions[3 * v];
        tmp[3 * v + 1] = positions[3 * v + 1];
        tmp[3 * v + 2] = positions[3 * v + 2];
        continue;
      }
      let x = 0, y = 0, z = 0;
      for (let o = o0; o < o1; o++) {
        const u = adj.list[o];
        x += positions[3 * u];
        y += positions[3 * u + 1];
        z += positions[3 * u + 2];
      }
      const k = 1 / (o1 - o0);
      tmp[3 * v] = positions[3 * v] + f * (x * k - positions[3 * v]);
      tmp[3 * v + 1] = positions[3 * v + 1] + f * (y * k - positions[3 * v + 1]);
      tmp[3 * v + 2] = positions[3 * v + 2] + f * (z * k - positions[3 * v + 2]);
    }
    positions.set(tmp);
  };
  for (let i = 0; i < iterations; i++) {
    step(lambda);
    step(mu);
  }
  return positions;
}

/** Area-weighted vertex normals. */
export function vertexNormals(positions, index) {
  const normals = new Float32Array(positions.length);
  for (let t = 0; t < index.length; t += 3) {
    const a = 3 * index[t], b = 3 * index[t + 1], c = 3 * index[t + 2];
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const p of [a, b, c]) {
      normals[p] += nx;
      normals[p + 1] += ny;
      normals[p + 2] += nz;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    normals[i] /= l;
    normals[i + 1] /= l;
    normals[i + 2] /= l;
  }
  return normals;
}

/**
 * Splits one indexed mesh into sub-meshes by a per-triangle group id, re-indexing vertices. Vertices on a boundary
 * between groups are duplicated (same position and normal), so the pieces still meet without a visible seam.
 */
export function splitByGroup(attributes, index, triGroup) {
  const groups = new Map();
  for (let t = 0; t < triGroup.length; t++) {
    const g = triGroup[t];
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(t);
  }
  const out = new Map();
  for (const [g, tris] of groups) {
    const remap = new Map();
    const idx = new Uint32Array(tris.length * 3);
    let o = 0;
    for (const t of tris) {
      for (let c = 0; c < 3; c++) {
        const v = index[3 * t + c];
        let r = remap.get(v);
        if (r === undefined) remap.set(v, (r = remap.size));
        idx[o++] = r;
      }
    }
    const attrs = {};
    for (const [name, { data, size }] of Object.entries(attributes)) {
      const T = data.constructor;
      const arr = new T(remap.size * size);
      for (const [v, r] of remap) for (let k = 0; k < size; k++) arr[r * size + k] = data[v * size + k];
      attrs[name] = arr;
    }
    out.set(g, { attributes: attrs, index: idx });
  }
  return out;
}

/** Keeps only the connected components (by shared vertices) with at least `minTriangles` triangles. */
export function dropSmallComponents(vertexCount, index, minTriangles) {
  const parent = new Int32Array(vertexCount).map((_, i) => i);
  const find = (x) => {
    while (parent[x] !== x) x = parent[x] = parent[parent[x]];
    return x;
  };
  for (let t = 0; t < index.length; t += 3) {
    const a = find(index[t]), b = find(index[t + 1]), c = find(index[t + 2]);
    parent[b] = a;
    parent[find(c)] = a;
  }
  const count = new Map();
  for (let t = 0; t < index.length; t += 3) {
    const r = find(index[t]);
    count.set(r, (count.get(r) ?? 0) + 1);
  }
  const keep = [];
  for (let t = 0; t < index.length; t += 3) if (count.get(find(index[t])) >= minTriangles) keep.push(index[t], index[t + 1], index[t + 2]);
  return Uint32Array.from(keep);
}

let simplifier = null;
/** meshoptimizer's simplifier (bundled with three.js), positions in mm. Returns a compacted { positions, index, remap }. */
export async function simplify(positions, index, ratio, errorMm, { lockBorder = false } = {}) {
  if (!simplifier) {
    const { MeshoptSimplifier } = await import("three/examples/jsm/libs/meshopt_simplifier.module.js");
    await MeshoptSimplifier.ready;
    simplifier = MeshoptSimplifier;
  }
  const target = Math.floor((index.length * ratio) / 3) * 3;
  const flags = ["ErrorAbsolute", ...(lockBorder ? ["LockBorder"] : [])];
  const [out] = simplifier.simplify(index, positions, 3, target, errorMm, flags);
  // compact: drop vertices no longer referenced
  const remap = new Int32Array(positions.length / 3).fill(-1);
  let n = 0;
  for (let i = 0; i < out.length; i++) if (remap[out[i]] < 0) remap[out[i]] = n++;
  const pos = new Float32Array(n * 3);
  for (let v = 0; v < remap.length; v++) {
    const r = remap[v];
    if (r < 0) continue;
    pos[3 * r] = positions[3 * v];
    pos[3 * r + 1] = positions[3 * v + 1];
    pos[3 * r + 2] = positions[3 * v + 2];
  }
  const idx = new Uint32Array(out.length);
  for (let i = 0; i < out.length; i++) idx[i] = remap[out[i]];
  return { positions: pos, index: idx, remap };
}
