// Voxel fields for the heart-realism pipeline: a regular grid in millimetres, exact near-surface distances to
// triangle meshes, inside/outside by ray parity, Euclidean distance transforms, blurs and surface-nets extraction.

export class Grid {
  constructor(min, max, h, pad = 3) {
    this.h = h;
    this.origin = min.map((v) => v - pad * h);
    this.n = max.map((v, k) => Math.ceil((v - min[k]) / h) + 2 * pad + 1);
    [this.nx, this.ny, this.nz] = this.n;
    this.size = this.nx * this.ny * this.nz;
  }
  idx(i, j, k) {
    return i + this.nx * (j + this.ny * k);
  }
  pos(i, j, k) {
    return [this.origin[0] + i * this.h, this.origin[1] + j * this.h, this.origin[2] + k * this.h];
  }
  /** Trilinear sample of a field at a point (mm); `outside` beyond the grid. */
  sample(field, x, y, z, outside = 1e3) {
    const { nx, ny, nz, h, origin } = this;
    const fx = (x - origin[0]) / h;
    const fy = (y - origin[1]) / h;
    const fz = (z - origin[2]) / h;
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const k = Math.floor(fz);
    if (i < 0 || j < 0 || k < 0 || i >= nx - 1 || j >= ny - 1 || k >= nz - 1) return outside;
    const tx = fx - i;
    const ty = fy - j;
    const tz = fz - k;
    const a = i + nx * (j + ny * k);
    const sx = 1;
    const sy = nx;
    const sz = nx * ny;
    const c00 = field[a] * (1 - tx) + field[a + sx] * tx;
    const c10 = field[a + sy] * (1 - tx) + field[a + sy + sx] * tx;
    const c01 = field[a + sz] * (1 - tx) + field[a + sz + sx] * tx;
    const c11 = field[a + sz + sy] * (1 - tx) + field[a + sz + sy + sx] * tx;
    return (c00 * (1 - ty) + c10 * ty) * (1 - tz) + (c01 * (1 - ty) + c11 * ty) * tz;
  }
  gradient(field, x, y, z, e = this.h * 0.5) {
    const g = [
      this.sample(field, x + e, y, z) - this.sample(field, x - e, y, z),
      this.sample(field, x, y + e, z) - this.sample(field, x, y - e, z),
      this.sample(field, x, y, z + e) - this.sample(field, x, y, z - e),
    ];
    const l = Math.hypot(...g) || 1;
    return [g[0] / l, g[1] / l, g[2] / l];
  }
}

/** Squared distance from p to triangle abc (Ericson, Real-Time Collision Detection 5.1.5). */
export function pointTriDist2(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  let qx, qy, qz;
  if (d1 <= 0 && d2 <= 0) {
    qx = ax; qy = ay; qz = az;
  } else {
    const bpx = px - bx, bpy = py - by, bpz = pz - bz;
    const d3 = abx * bpx + aby * bpy + abz * bpz;
    const d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) {
      qx = bx; qy = by; qz = bz;
    } else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) {
        const v = d1 / (d1 - d3);
        qx = ax + v * abx; qy = ay + v * aby; qz = az + v * abz;
      } else {
        const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
        const d5 = abx * cpx + aby * cpy + abz * cpz;
        const d6 = acx * cpx + acy * cpy + acz * cpz;
        if (d6 >= 0 && d5 <= d6) {
          qx = cx; qy = cy; qz = cz;
        } else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) {
            const w = d2 / (d2 - d6);
            qx = ax + w * acx; qy = ay + w * acy; qz = az + w * acz;
          } else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
              const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
              qx = bx + w * (cx - bx); qy = by + w * (cy - by); qz = bz + w * (cz - bz);
            } else {
              const denom = 1 / (va + vb + vc);
              const v = vb * denom;
              const w = vc * denom;
              qx = ax + abx * v + acx * w; qy = ay + aby * v + acy * w; qz = az + abz * v + acz * w;
            }
          }
        }
      }
    }
  }
  const dx = px - qx, dy = py - qy, dz = pz - qz;
  return dx * dx + dy * dy + dz * dz;
}

/** Exact unsigned distance (mm) to the mesh for voxels within `band` mm; others stay at `far`. */
export function bandDistance(grid, positions, index, band, far = 1e3) {
  const out = new Float32Array(grid.size).fill(far * far);
  const { h, origin, nx, ny, nz } = grid;
  const P = positions;
  const triCount = index.length / 3;
  for (let t = 0; t < triCount; t++) {
    const a = index[3 * t] * 3, b = index[3 * t + 1] * 3, c = index[3 * t + 2] * 3;
    const ax = P[a], ay = P[a + 1], az = P[a + 2];
    const bx = P[b], by = P[b + 1], bz = P[b + 2];
    const cx = P[c], cy = P[c + 1], cz = P[c + 2];
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - band - origin[0]) / h));
    const i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) + band - origin[0]) / h));
    const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - band - origin[1]) / h));
    const j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) + band - origin[1]) / h));
    const k0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - band - origin[2]) / h));
    const k1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) + band - origin[2]) / h));
    const b2 = band * band;
    for (let k = k0; k <= k1; k++) {
      const pz = origin[2] + k * h;
      for (let j = j0; j <= j1; j++) {
        const py = origin[1] + j * h;
        let id = i0 + nx * (j + ny * k);
        for (let i = i0; i <= i1; i++, id++) {
          const px = origin[0] + i * h;
          const d2 = pointTriDist2(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz);
          if (d2 < out[id] && d2 < b2) out[id] = d2;
        }
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.sqrt(out[i]);
  return out;
}

/**
 * Inside/outside by ray parity along each axis, majority of three (robust to small holes and seams).
 * Returns Uint8Array (1 inside).
 */
export function parityInside(grid, positions, index) {
  const votes = new Uint8Array(grid.size);
  for (let axis = 0; axis < 3; axis++) parityAxis(grid, positions, index, axis, votes);
  for (let i = 0; i < votes.length; i++) votes[i] = votes[i] >= 2 ? 1 : 0;
  return votes;
}

function parityAxis(grid, P, index, axis, votes) {
  const ua = (axis + 1) % 3;
  const va = (axis + 2) % 3;
  const { h, origin, n } = grid;
  const nu = n[ua];
  const nv = n[va];
  const eps = h * 1.3e-4; // keep column centres off triangle edges and vertices
  const ou = origin[ua] + eps * 0.7071;
  const ov = origin[va] + eps * 0.3183;
  const hits = new Map();
  const triCount = index.length / 3;
  for (let t = 0; t < triCount; t++) {
    const a = index[3 * t] * 3, b = index[3 * t + 1] * 3, c = index[3 * t + 2] * 3;
    const au = P[a + ua], av = P[a + va], aw = P[a + axis];
    const bu = P[b + ua], bv = P[b + va], bw = P[b + axis];
    const cu = P[c + ua], cv = P[c + va], cw = P[c + axis];
    const det = (bu - au) * (cv - av) - (cu - au) * (bv - av);
    if (Math.abs(det) < 1e-18) continue;
    const i0 = Math.max(0, Math.ceil((Math.min(au, bu, cu) - ou) / h));
    const i1 = Math.min(nu - 1, Math.floor((Math.max(au, bu, cu) - ou) / h));
    const j0 = Math.max(0, Math.ceil((Math.min(av, bv, cv) - ov) / h));
    const j1 = Math.min(nv - 1, Math.floor((Math.max(av, bv, cv) - ov) / h));
    for (let j = j0; j <= j1; j++) {
      const pv = ov + j * h;
      for (let i = i0; i <= i1; i++) {
        const pu = ou + i * h;
        const l1 = ((bu - pu) * (cv - pv) - (cu - pu) * (bv - pv)) / det;
        const l2 = ((cu - pu) * (av - pv) - (au - pu) * (cv - pv)) / det;
        const l3 = 1 - l1 - l2;
        if (l1 < 0 || l2 < 0 || l3 < 0) continue;
        const w = l1 * aw + l2 * bw + l3 * cw;
        const key = i + nu * j;
        let list = hits.get(key);
        if (!list) hits.set(key, (list = []));
        list.push(w);
      }
    }
  }
  const nw = n[axis];
  const stride = [1, grid.nx, grid.nx * grid.ny];
  for (const [key, list] of hits) {
    if (list.length < 2) continue;
    list.sort((x, y) => x - y);
    const i = key % nu;
    const j = (key - i) / nu;
    const base = i * stride[ua] + j * stride[va];
    for (let p = 0; p + 1 < list.length; p += 2) {
      const k0 = Math.max(0, Math.ceil((list[p] - origin[axis]) / h));
      const k1 = Math.min(nw - 1, Math.floor((list[p + 1] - origin[axis]) / h));
      for (let k = k0; k <= k1; k++) votes[base + k * stride[axis]] += 1;
    }
  }
}

/** Euclidean distance (mm) from every voxel to the nearest voxel where mask is 1 (Felzenszwalb–Huttenlocher). */
export function edt(grid, mask) {
  const { nx, ny, nz, h } = grid;
  const INF = 1e20;
  const d = new Float64Array(grid.size);
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? 0 : INF;
  const maxN = Math.max(nx, ny, nz);
  const f = new Float64Array(maxN);
  const out = new Float64Array(maxN);
  const v = new Int32Array(maxN);
  const z = new Float64Array(maxN + 1);
  const pass = (count, stride, starts) => {
    for (const start of starts) {
      for (let q = 0; q < count; q++) f[q] = d[start + q * stride];
      dt1(f, count, out, v, z);
      for (let q = 0; q < count; q++) d[start + q * stride] = out[q];
    }
  };
  const startsFor = (axis) => {
    const list = [];
    if (axis === 0) for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) list.push(nx * (j + ny * k));
    if (axis === 1) for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) list.push(i + nx * ny * k);
    if (axis === 2) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) list.push(i + nx * j);
    return list;
  };
  pass(nx, 1, startsFor(0));
  pass(ny, nx, startsFor(1));
  pass(nz, nx * ny, startsFor(2));
  const res = new Float32Array(grid.size);
  for (let i = 0; i < res.length; i++) res[i] = Math.sqrt(d[i]) * h;
  return res;
}

function dt1(f, n, d, v, z) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let p = v[k];
    let s = (f[q] + q * q - (f[p] + p * p)) / (2 * q - 2 * p);
    while (s <= z[k]) {
      k--;
      p = v[k];
      s = (f[q] + q * q - (f[p] + p * p)) / (2 * q - 2 * p);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const p = v[k];
    d[q] = Math.min(1e20, (q - p) * (q - p) + f[p]);
  }
}

/** Signed distance (mm, negative inside) from a binary mask, accurate to about a voxel. */
export function signedFromMask(grid, inside) {
  const outsideMask = new Uint8Array(grid.size);
  for (let i = 0; i < grid.size; i++) outsideMask[i] = inside[i] ? 0 : 1;
  const dIn = edt(grid, outsideMask); // for inside voxels: distance to nearest outside voxel
  const dOut = edt(grid, inside);
  const s = new Float32Array(grid.size);
  const half = grid.h * 0.5;
  for (let i = 0; i < grid.size; i++) s[i] = inside[i] ? -(dIn[i] - half) : dOut[i] - half;
  return s;
}

/** Separable Gaussian blur of a field (in place), sigma in mm. */
export function blur(grid, field, sigma) {
  const r = Math.max(1, Math.ceil((sigma * 2.5) / grid.h));
  const w = [];
  let sum = 0;
  for (let q = -r; q <= r; q++) {
    const x = (q * grid.h) / sigma;
    w.push(Math.exp(-0.5 * x * x));
    sum += w[w.length - 1];
  }
  for (let q = 0; q < w.length; q++) w[q] /= sum;
  const { nx, ny, nz } = grid;
  const line = new Float32Array(Math.max(nx, ny, nz));
  const run = (count, stride, start) => {
    for (let q = 0; q < count; q++) line[q] = field[start + q * stride];
    for (let q = 0; q < count; q++) {
      let acc = 0;
      for (let o = -r; o <= r; o++) {
        const p = Math.min(count - 1, Math.max(0, q + o));
        acc += w[o + r] * line[p];
      }
      field[start + q * stride] = acc;
    }
  };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) run(nx, 1, nx * (j + ny * k));
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) run(ny, nx, i + nx * ny * k);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) run(nz, nx * ny, i + nx * j);
  return field;
}

/**
 * Surface nets on `field` at `iso` (negative = inside). Returns { positions (mm), index, cells } with outward-facing
 * (counter-clockwise seen from outside) triangles. `cells[v]` is the voxel index of each vertex's cell corner.
 */
export function surfaceNets(grid, field, iso = 0) {
  const { nx, ny, nz, h, origin } = grid;
  const sx = 1, sy = nx, sz = nx * ny;
  const vmap = new Int32Array(grid.size).fill(-1);
  const pos = [];
  const cells = [];
  const corner = [0, sx, sy, sx + sy, sz, sz + sx, sz + sy, sz + sx + sy];
  const coff = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const vals = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const base = i + nx * (j + ny * k);
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          vals[c] = field[base + corner[c]] - iso;
          if (vals[c] < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let px = 0, py = 0, pz = 0, count = 0;
        for (const [a, b] of edges) {
          const va = vals[a], vb = vals[b];
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          px += coff[a][0] + t * (coff[b][0] - coff[a][0]);
          py += coff[a][1] + t * (coff[b][1] - coff[a][1]);
          pz += coff[a][2] + t * (coff[b][2] - coff[a][2]);
          count++;
        }
        vmap[base] = pos.length / 3;
        pos.push(origin[0] + (i + px / count) * h, origin[1] + (j + py / count) * h, origin[2] + (k + pz / count) * h);
        cells.push(base);
      }
    }
  }
  const index = [];
  const quad = (a, b, c, d) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    // split along the shorter diagonal
    const d1 = dist2(pos, a, c);
    const d2 = dist2(pos, b, d);
    if (d1 <= d2) index.push(a, b, c, a, c, d);
    else index.push(a, b, d, b, c, d);
  };
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const base = i + nx * (j + ny * k);
        const v0 = field[base] - iso;
        const in0 = v0 < 0;
        // x edge: base -> base+sx, shared by cells offset in y,z
        if (i < nx - 1 && in0 !== field[base + sx] - iso < 0) {
          const a = vmap[base - sy - sz], b = vmap[base - sz], c = vmap[base], d = vmap[base - sy];
          if (in0) quad(a, b, c, d);
          else quad(d, c, b, a);
        }
        if (j < ny - 1 && in0 !== field[base + sy] - iso < 0) {
          // cells offset in z,x; order (z,x) CCW gives +y
          const a = vmap[base - sz - sx], b = vmap[base - sx], c = vmap[base], d = vmap[base - sz];
          if (in0) quad(a, b, c, d);
          else quad(d, c, b, a);
        }
        if (k < nz - 1 && in0 !== field[base + sz] - iso < 0) {
          const a = vmap[base - sx - sy], b = vmap[base - sy], c = vmap[base], d = vmap[base - sx];
          if (in0) quad(a, b, c, d);
          else quad(d, c, b, a);
        }
      }
    }
  }
  return { positions: Float32Array.from(pos), index: Uint32Array.from(index), cells: Int32Array.from(cells) };
}

function dist2(p, a, b) {
  const dx = p[3 * a] - p[3 * b], dy = p[3 * a + 1] - p[3 * b + 1], dz = p[3 * a + 2] - p[3 * b + 2];
  return dx * dx + dy * dy + dz * dz;
}

/** Voxels not in `solid` that are connected (6-neighbour) to the grid boundary. */
export function floodExterior(grid, solid) {
  const { nx, ny, nz } = grid;
  const out = new Uint8Array(grid.size);
  const queue = new Int32Array(grid.size);
  let head = 0, tail = 0;
  const seed = (id) => {
    if (!solid[id] && !out[id]) {
      out[id] = 1;
      queue[tail++] = id;
    }
  };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (i === 0 || j === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1) seed(i + nx * (j + ny * k));
  }
  const sy = nx, sz = nx * ny;
  while (head < tail) {
    const id = queue[head++];
    const i = id % nx;
    const j = ((id - i) / nx) % ny;
    const k = (id - i - j * nx) / sz;
    if (i > 0) seed(id - 1);
    if (i < nx - 1) seed(id + 1);
    if (j > 0) seed(id - sy);
    if (j < ny - 1) seed(id + sy);
    if (k > 0) seed(id - sz);
    if (k < nz - 1) seed(id + sz);
  }
  return out;
}

/** Polynomial smooth minimum (k in mm). */
export function smin(a, b, k) {
  const hh = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - hh * hh * k * 0.25;
}
