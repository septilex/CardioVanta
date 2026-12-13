// Centreline paths: skeletons of thin source tubes, resampling, smoothing, projection onto a surface field, walking
// along a surface, and swept tube meshes with tapering radius.

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const V = { sub, add, mul, dot, cross, len, norm, dist: (a, b) => len(sub(a, b)), lerp: (a, b, t) => add(a, mul(sub(b, a), t)) };

/**
 * Centreline of a thin tube mesh: vertices clustered at `cell` mm, a minimum spanning tree over nearby clusters, and
 * the tree's longest path. Returns an ordered polyline (mm).
 */
export function skeleton(positions, cell = 1.0, link = 2.2) {
  // coarse meshes need a longer link: grow it until one tree holds most of the clusters
  for (let l = link; ; l *= 1.4) {
    const r = skeletonAt(positions, cell, l);
    if (r.coverage >= 0.85 || l > 12) return r.path;
  }
}

function skeletonAt(positions, cell, link) {
  const clusters = new Map();
  for (let i = 0; i < positions.length; i += 3) {
    const key = `${Math.floor(positions[i] / cell)},${Math.floor(positions[i + 1] / cell)},${Math.floor(positions[i + 2] / cell)}`;
    let c = clusters.get(key);
    if (!c) clusters.set(key, (c = [0, 0, 0, 0]));
    c[0] += positions[i];
    c[1] += positions[i + 1];
    c[2] += positions[i + 2];
    c[3] += 1;
  }
  const pts = [...clusters.values()].map((c) => [c[0] / c[3], c[1] / c[3], c[2] / c[3]]);
  const n = pts.length;
  // Prim's MST on the graph of clusters within `link` mm (dense O(n^2) is fine for a few thousand clusters)
  const inTree = new Uint8Array(n);
  const best = new Float64Array(n).fill(Infinity);
  const parent = new Int32Array(n).fill(-1);
  const adj = Array.from({ length: n }, () => []);
  // grow from every unvisited node, so disconnected pieces each get a tree; join pieces later by nearest gap
  for (let root = 0; root < n; root++) {
    if (inTree[root]) continue;
    best[root] = 0;
    const frontier = [root];
    while (frontier.length) {
      let bi = 0;
      for (let k = 1; k < frontier.length; k++) if (best[frontier[k]] < best[frontier[bi]]) bi = k;
      const u = frontier[bi];
      frontier.splice(bi, 1);
      if (inTree[u]) continue;
      inTree[u] = 1;
      if (parent[u] >= 0) {
        adj[u].push([parent[u], best[u]]);
        adj[parent[u]].push([u, best[u]]);
      }
      for (let v = 0; v < n; v++) {
        if (inTree[v]) continue;
        const d = V.dist(pts[u], pts[v]);
        if (d <= link && d < best[v]) {
          best[v] = d;
          parent[v] = u;
          frontier.push(v);
        }
      }
    }
  }
  const farthest = (start) => {
    const dist = new Float64Array(n).fill(-1);
    const prev = new Int32Array(n).fill(-1);
    dist[start] = 0;
    const stack = [start];
    while (stack.length) {
      const u = stack.pop();
      for (const [v, w] of adj[u]) {
        if (dist[v] >= 0) continue;
        dist[v] = dist[u] + w;
        prev[v] = u;
        stack.push(v);
      }
    }
    let far = start;
    for (let v = 0; v < n; v++) if (dist[v] > dist[far]) far = v;
    return { far, prev, length: dist[far] };
  };
  // the longest path of the largest tree
  let bestPath = [];
  let bestSize = 0;
  const seen = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    if (seen[s]) continue;
    const a = farthest(s);
    const b = farthest(a.far);
    const path = [];
    for (let v = b.far; v >= 0; v = b.prev[v]) path.push(v);
    // mark this component as seen
    const st = [s];
    seen[s] = 1;
    let size = 1;
    while (st.length) {
      const u = st.pop();
      for (const [v] of adj[u]) if (!seen[v]) {
        seen[v] = 1;
        size++;
        st.push(v);
      }
    }
    if (size > bestSize) {
      bestSize = size;
      bestPath = path;
    }
  }
  return { path: bestPath.map((i) => pts[i]), coverage: bestSize / n };
}

/** Resamples a polyline at (about) `step` mm spacing. */
export function resample(path, step) {
  const lengths = [0];
  for (let i = 1; i < path.length; i++) lengths.push(lengths[i - 1] + V.dist(path[i - 1], path[i]));
  const total = lengths[lengths.length - 1];
  const count = Math.max(2, Math.round(total / step) + 1);
  const out = [];
  let j = 0;
  for (let k = 0; k < count; k++) {
    const s = (total * k) / (count - 1);
    while (j < path.length - 2 && lengths[j + 1] < s) j++;
    const seg = lengths[j + 1] - lengths[j] || 1;
    out.push(V.lerp(path[j], path[j + 1], (s - lengths[j]) / seg));
  }
  return out;
}

export function pathLength(path) {
  let l = 0;
  for (let i = 1; i < path.length; i++) l += V.dist(path[i - 1], path[i]);
  return l;
}

/** Laplacian smoothing with fixed end points. */
export function smoothPath(path, iterations = 10, k = 0.5) {
  let p = path.map((q) => [...q]);
  for (let it = 0; it < iterations; it++) {
    const next = p.map((q) => [...q]);
    for (let i = 1; i < p.length - 1; i++) next[i] = V.lerp(p[i], V.mul(V.add(p[i - 1], p[i + 1]), 0.5), k);
    p = next;
  }
  return p;
}

/** Moves a point onto the level set `offset` of a signed distance field (Newton steps along the gradient). */
export function project(grid, field, p, offset = 0, steps = 6) {
  let q = [...p];
  for (let s = 0; s < steps; s++) {
    const d = grid.sample(field, q[0], q[1], q[2]) - offset;
    if (Math.abs(d) < 0.01) break;
    const g = grid.gradient(field, q[0], q[1], q[2]);
    q = V.sub(q, V.mul(g, Math.max(-4, Math.min(4, d))));
  }
  return q;
}

/**
 * Walks along a surface from `start`, heading toward `target` (bent by `bend`: a side direction mixed in, fading out),
 * for `length` mm; each step is projected back onto the surface at `offset`.
 */
export function walk(grid, field, start, target, length, { offset = 0, step = 1, bend = null, bendFade = 0.5, inertia = 0.7, wiggle = 0, seed = 1 } = {}) {
  const pts = [project(grid, field, start, offset)];
  let dir = V.norm(V.sub(target, start));
  let travelled = 0;
  while (travelled < length) {
    const p = pts[pts.length - 1];
    const n = grid.gradient(field, p[0], p[1], p[2]);
    let want = V.norm(V.sub(target, p));
    if (bend) {
      const f = Math.max(0, 1 - travelled / (length * bendFade));
      want = V.norm(V.add(want, V.mul(bend, f)));
    }
    if (wiggle) {
      // gentle meander: a sideways push that varies smoothly along the vessel (two incommensurate sines)
      const side = V.norm(V.cross(n, dir));
      const w = Math.sin(travelled / 9 + seed * 1.7) + 0.6 * Math.sin(travelled / 4.3 + seed * 3.1);
      want = V.norm(V.add(want, V.mul(side, wiggle * w)));
    }
    let d = V.norm(V.add(V.mul(dir, inertia), V.mul(want, 1 - inertia)));
    d = V.norm(V.sub(d, V.mul(n, V.dot(d, n)))); // tangent to the surface
    dir = d;
    const q = project(grid, field, V.add(p, V.mul(d, step)), offset);
    travelled += step;
    pts.push(q);
    if (V.dist(q, target) < step * 1.5) break;
  }
  return pts;
}

/**
 * A swept tube along `path` with per-point radius (rotation-minimising frames), rounded caps at both ends unless
 * `openStart`. Returns { positions, normals, index } (mm).
 */
export function tube(path, radii, { segments = 12, capStart = true, capEnd = true } = {}) {
  const n = path.length;
  const tangents = path.map((p, i) => V.norm(V.sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)])));
  // initial normal: any vector perpendicular to the first tangent
  let ref = Math.abs(tangents[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let normal = V.norm(V.cross(V.cross(tangents[0], ref), tangents[0]));
  const frames = [];
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      // double reflection (Wang et al.) simplified: project the previous normal onto the new tangent plane
      normal = V.norm(V.sub(normal, V.mul(tangents[i], V.dot(normal, tangents[i]))));
    }
    frames.push([normal, V.cross(tangents[i], normal)]);
  }
  const pos = [];
  const nor = [];
  const idx = [];
  const ring = (c, t, nrm, bin, r, offsetAlong = 0, scale = 1) => {
    const start = pos.length / 3;
    for (let s = 0; s < segments; s++) {
      const a = (2 * Math.PI * s) / segments;
      const dir = V.add(V.mul(nrm, Math.cos(a)), V.mul(bin, Math.sin(a)));
      const radial = V.mul(dir, scale);
      const nn = V.norm(V.add(radial, V.mul(t, offsetAlong)));
      const p = V.add(V.add(c, V.mul(dir, r * scale)), V.mul(t, offsetAlong * r));
      pos.push(...p);
      nor.push(...nn);
    }
    return start;
  };
  const rings = [];
  const CAP_RINGS = 4;
  if (capStart) {
    for (let k = CAP_RINGS; k >= 1; k--) {
      const ang = (k / (CAP_RINGS + 1)) * (Math.PI / 2);
      rings.push(ring(path[0], tangents[0], frames[0][0], frames[0][1], radii[0], -Math.sin(ang), Math.cos(ang)));
    }
  }
  for (let i = 0; i < n; i++) rings.push(ring(path[i], tangents[i], frames[i][0], frames[i][1], radii[i]));
  if (capEnd) {
    for (let k = 1; k <= CAP_RINGS; k++) {
      const ang = (k / (CAP_RINGS + 1)) * (Math.PI / 2);
      rings.push(ring(path[n - 1], tangents[n - 1], frames[n - 1][0], frames[n - 1][1], radii[n - 1], Math.sin(ang), Math.cos(ang)));
    }
  }
  for (let r = 0; r + 1 < rings.length; r++) {
    const a = rings[r], b = rings[r + 1];
    for (let s = 0; s < segments; s++) {
      const s1 = (s + 1) % segments;
      idx.push(a + s, a + s1, b + s, a + s1, b + s1, b + s);
    }
  }
  // close the caps with a fan to a pole
  const pole = (ringStart, c, t, sign) => {
    const p = pos.length / 3;
    pos.push(...c);
    nor.push(...V.mul(t, sign));
    for (let s = 0; s < segments; s++) {
      const s1 = (s + 1) % segments;
      if (sign < 0) idx.push(p, ringStart + s1, ringStart + s);
      else idx.push(p, ringStart + s, ringStart + s1);
    }
  };
  if (capStart) pole(rings[0], V.add(path[0], V.mul(tangents[0], -radii[0])), tangents[0], -1);
  if (capEnd) pole(rings[rings.length - 1], V.add(path[n - 1], V.mul(tangents[n - 1], radii[n - 1])), tangents[n - 1], 1);
  return { positions: Float32Array.from(pos), normals: Float32Array.from(nor), index: Uint32Array.from(idx) };
}

/** Distance from p to segment ab. */
export function segDist(p, a, b) {
  const ab = V.sub(b, a);
  const t = Math.max(0, Math.min(1, V.dot(V.sub(p, a), ab) / (V.dot(ab, ab) || 1)));
  return V.dist(p, V.add(a, V.mul(ab, t)));
}
