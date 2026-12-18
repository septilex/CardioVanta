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

/** Laplacian smoothing of a per-vertex attribute (`size` components) over the mesh, `iterations` times, factor `k`. */
export function smoothAttribute(adj, data, size, iterations, k = 0.5, frozen = null) {
  const n = data.length / size;
  let a = Float32Array.from(data);
  let b = new Float32Array(a.length);
  for (let it = 0; it < iterations; it++) {
    for (let v = 0; v < n; v++) {
      const o0 = adj.offsets[v], o1 = adj.offsets[v + 1];
      for (let c = 0; c < size; c++) {
        if (o1 === o0 || (frozen && frozen[v])) {
          b[v * size + c] = a[v * size + c];
          continue;
        }
        let s = 0;
        for (let o = o0; o < o1; o++) s += a[adj.list[o] * size + c];
        b[v * size + c] = a[v * size + c] + k * (s / (o1 - o0) - a[v * size + c]);
      }
    }
    [a, b] = [b, a];
  }
  return a;
}

/**
 * Removes label noise from a per-vertex label: a few passes of a majority filter, then connected same-label islands
 * smaller than `minIsland` vertices take the most common label around them. 255 is "no label" and is left alone.
 */
export function cleanLabels(adj, labels, { passes = 3, minIsland = 120 } = {}) {
  const n = labels.length;
  let cur = Uint8Array.from(labels);
  for (let p = 0; p < passes; p++) {
    const next = Uint8Array.from(cur);
    for (let v = 0; v < n; v++) {
      const counts = new Map([[cur[v], 1.5]]);
      for (let o = adj.offsets[v]; o < adj.offsets[v + 1]; o++) {
        const l = cur[adj.list[o]];
        counts.set(l, (counts.get(l) ?? 0) + 1);
      }
      let best = cur[v], bc = 0;
      for (const [l, c] of counts) if (c > bc) [best, bc] = [l, c];
      next[v] = best;
    }
    cur = next;
  }
  // islands
  for (let round = 0; round < 3; round++) {
    const comp = new Int32Array(n).fill(-1);
    let changed = 0;
    for (let s = 0; s < n; s++) {
      if (comp[s] >= 0) continue;
      const members = [s];
      comp[s] = s;
      for (let i = 0; i < members.length; i++) {
        const v = members[i];
        for (let o = adj.offsets[v]; o < adj.offsets[v + 1]; o++) {
          const u = adj.list[o];
          if (comp[u] < 0 && cur[u] === cur[s]) {
            comp[u] = s;
            members.push(u);
          }
        }
      }
      if (members.length >= minIsland) continue;
      const around = new Map();
      for (const v of members)
        for (let o = adj.offsets[v]; o < adj.offsets[v + 1]; o++) {
          const l = cur[adj.list[o]];
          if (l !== cur[s]) around.set(l, (around.get(l) ?? 0) + 1);
        }
      let best = cur[s], bc = 0;
      for (const [l, c] of around) if (c > bc) [best, bc] = [l, c];
      if (best === cur[s]) continue;
      for (const v of members) cur[v] = best;
      changed += members.length;
    }
    if (!changed) break;
  }
  return cur;
}

/**
 * Splits a labelled mesh along smooth curves instead of along triangle edges: each label's one-hot indicator is
 * smoothed over the surface (near the boundaries only), and every triangle whose vertices disagree is cut where the
 * two (or three) strongest labels are equal. Edge crossings are shared by both triangles of an edge, so the pieces
 * still form one watertight surface. Returns new positions, normals, per-vertex label and index, and the label of each
 * new triangle.
 */
export function isoSplit(positions, normals, index, labels, adj, { iterations = 10, rings = 8 } = {}) {
  const n = labels.length;
  // vertices within `rings` of a boundary
  const near = new Uint8Array(n);
  let frontier = [];
  for (let v = 0; v < n; v++)
    for (let o = adj.offsets[v]; o < adj.offsets[v + 1]; o++)
      if (labels[adj.list[o]] !== labels[v]) {
        near[v] = 1;
        frontier.push(v);
        break;
      }
  for (let r = 0; r < rings; r++) {
    const next = [];
    for (const v of frontier)
      for (let o = adj.offsets[v]; o < adj.offsets[v + 1]; o++) {
        const u = adj.list[o];
        if (!near[u]) {
          near[u] = 1;
          next.push(u);
        }
      }
    frontier = next;
  }
  // sparse soft labels: up to 4 (label, weight) per vertex
  const K = 4;
  let L = new Uint8Array(n * K).fill(255), W = new Float32Array(n * K);
  for (let v = 0; v < n; v++) {
    L[v * K] = labels[v];
    W[v * K] = 1;
  }
  const acc = new Map();
  for (let it = 0; it < iterations; it++) {
    const L2 = Uint8Array.from(L), W2 = Float32Array.from(W);
    for (let v = 0; v < n; v++) {
      if (!near[v]) continue;
      acc.clear();
      const deg = adj.offsets[v + 1] - adj.offsets[v];
      for (let k = 0; k < K; k++) if (L[v * K + k] !== 255) acc.set(L[v * K + k], W[v * K + k] * 0.5);
      for (let o = adj.offsets[v]; o < adj.offsets[v + 1]; o++) {
        const u = adj.list[o];
        for (let k = 0; k < K; k++) {
          const l = L[u * K + k];
          if (l === 255) continue;
          acc.set(l, (acc.get(l) ?? 0) + (0.5 * W[u * K + k]) / deg);
        }
      }
      const top = [...acc].sort((a, b) => b[1] - a[1]).slice(0, K);
      const sum = top.reduce((s, e) => s + e[1], 0) || 1;
      for (let k = 0; k < K; k++) {
        L2[v * K + k] = k < top.length ? top[k][0] : 255;
        W2[v * K + k] = k < top.length ? top[k][1] / sum : 0;
      }
    }
    L = L2;
    W = W2;
  }
  const weight = (v, l) => {
    for (let k = 0; k < K; k++) if (L[v * K + k] === l) return W[v * K + k];
    return 0;
  };
  const arg = new Uint8Array(n);
  for (let v = 0; v < n; v++) arg[v] = L[v * K];

  const pos = Array.from(positions), nor = Array.from(normals), lab = Array.from(arg);
  const edgeVertex = new Map();
  const crossing = (u, v) => {
    const key = u < v ? u * n + v : v * n + u;
    let m = edgeVertex.get(key);
    if (m !== undefined) return m;
    const a = arg[u], b = arg[v];
    const su = weight(u, a) - weight(u, b), sv = weight(v, a) - weight(v, b);
    let t = su / (su - sv || 1);
    t = Math.min(0.92, Math.max(0.08, Number.isFinite(t) ? t : 0.5));
    m = pos.length / 3;
    for (let c = 0; c < 3; c++) pos.push(positions[3 * u + c] + (positions[3 * v + c] - positions[3 * u + c]) * t);
    const nn = [0, 1, 2].map((c) => normals[3 * u + c] + (normals[3 * v + c] - normals[3 * u + c]) * t);
    const l = Math.hypot(...nn) || 1;
    nor.push(nn[0] / l, nn[1] / l, nn[2] / l);
    lab.push(t < 0.5 ? a : b);
    edgeVertex.set(key, m);
    return m;
  };
  const outIdx = [], outGroup = [];
  const emit = (a, b, c, g) => {
    outIdx.push(a, b, c);
    outGroup.push(g);
  };
  for (let t = 0; t < index.length; t += 3) {
    let a = index[t], b = index[t + 1], c = index[t + 2];
    const la = arg[a], lb = arg[b], lc = arg[c];
    if (la === lb && lb === lc) {
      emit(a, b, c, la);
      continue;
    }
    if (la !== lb && lb !== lc && la !== lc) {
      const mab = crossing(a, b), mbc = crossing(b, c), mca = crossing(c, a);
      const g = pos.length / 3;
      for (let k = 0; k < 3; k++) pos.push((pos[3 * mab + k] + pos[3 * mbc + k] + pos[3 * mca + k]) / 3);
      const nn = [0, 1, 2].map((k) => nor[3 * mab + k] + nor[3 * mbc + k] + nor[3 * mca + k]);
      const l = Math.hypot(...nn) || 1;
      nor.push(nn[0] / l, nn[1] / l, nn[2] / l);
      lab.push(la);
      emit(a, mab, g, la);
      emit(a, g, mca, la);
      emit(b, mbc, g, lb);
      emit(b, g, mab, lb);
      emit(c, mca, g, lc);
      emit(c, g, mbc, lc);
      continue;
    }
    // two labels: rotate so the odd one out is last
    if (lb === lc) [a, b, c] = [b, c, a];
    else if (la === lc) [a, b, c] = [c, a, b];
    const mbc = crossing(b, c), mca = crossing(c, a);
    emit(a, b, mbc, arg[a]);
    emit(a, mbc, mca, arg[a]);
    emit(mbc, c, mca, arg[c]);
  }
  return {
    positions: Float32Array.from(pos),
    normals: Float32Array.from(nor),
    labels: Uint8Array.from(lab),
    index: Uint32Array.from(outIdx),
    groups: Uint8Array.from(outGroup),
  };
}
