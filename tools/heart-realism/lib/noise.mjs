// Deterministic procedural noise (no randomness at run time): value noise, fBm and cellular (Worley) noise.

function hash3(i, j, k, seed = 0) {
  let h = (i * 374761393 + j * 668265263 + k * 1274126177 + seed * 974711) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

/** Value noise in [0, 1) with a feature size of `scale` mm. */
export function valueNoise(x, y, z, scale, seed = 0) {
  const fx = x / scale, fy = y / scale, fz = z / scale;
  const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz);
  const u = fade(fx - i), v = fade(fy - j), w = fade(fz - k);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(hash3(i, j, k, seed), hash3(i + 1, j, k, seed), u), l(hash3(i, j + 1, k, seed), hash3(i + 1, j + 1, k, seed), u), v),
    l(l(hash3(i, j, k + 1, seed), hash3(i + 1, j, k + 1, seed), u), l(hash3(i, j + 1, k + 1, seed), hash3(i + 1, j + 1, k + 1, seed), u), v),
    w
  );
}

/** Fractal value noise in about [-1, 1]. */
export function fbm(x, y, z, scale, octaves = 4, seed = 0) {
  let sum = 0, amp = 1, norm = 0, s = scale;
  for (let o = 0; o < octaves; o++) {
    sum += amp * (valueNoise(x, y, z, s, seed + o * 17) * 2 - 1);
    norm += amp;
    amp *= 0.5;
    s *= 0.5;
  }
  return sum / norm;
}

/** Cellular noise: distances (in units of `scale`) to the nearest and second-nearest feature point. */
export function worley(x, y, z, scale, seed = 0) {
  const fx = x / scale, fy = y / scale, fz = z / scale;
  const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz);
  let f1 = 9, f2 = 9;
  for (let a = -1; a <= 1; a++) {
    for (let b = -1; b <= 1; b++) {
      for (let c = -1; c <= 1; c++) {
        const px = i + a + hash3(i + a, j + b, k + c, seed);
        const py = j + b + hash3(i + a, j + b, k + c, seed + 1);
        const pz = k + c + hash3(i + a, j + b, k + c, seed + 2);
        const d = Math.hypot(px - fx, py - fy, pz - fz);
        if (d < f1) {
          f2 = f1;
          f1 = d;
        } else if (d < f2) f2 = d;
      }
    }
  }
  return [f1, f2];
}
