/**
 * Decides whether the changing colour of a forehead shows a clear pulse at all. The number on the page is not from here: it
 * is worked out on our server by webcam-pulse-detector's code, which always gives a number, also for a wall.
 *
 * The three colours are combined so that changes in brightness cancel out (the "plane orthogonal to skin" method: Wang and
 * others, 2017, doi 10.1109/TBME.2016.2609282). A rhythm counts only when it stands out and both ends of the recording show it.
 */
export type Colour = readonly [red: number, green: number, blue: number];
export interface Sample {
  /** Seconds. */
  t: number;
  skin: Colour;
}

export const SECONDS = 20;
const HZ = 30;
const LOWEST = 50;
const HIGHEST = 180;
const WINDOW_S = 1.6;
const STEP = 0.5; // beats a minute between the speeds that are tried
const NEAR = 6; // power this close to the strongest speed belongs to it
export const CLEAR = 0.4; // the least share of the power that the pulse must hold
const PARTS_APART = 5;
const FEWEST_FPS = 12;

/** The colours at even times: a camera's pictures do not come evenly. */
function even(samples: readonly Sample[]): Float64Array[] {
  const count = Math.floor((samples[samples.length - 1].t - samples[0].t) * HZ);
  const out = [0, 1, 2].map(() => new Float64Array(count));
  for (let i = 0, k = 0; i < count; i++) {
    const t = samples[0].t + i / HZ;
    while (k < samples.length - 2 && samples[k + 1].t < t) k++;
    const [a, b] = [samples[k], samples[k + 1]];
    const f = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
    for (let c = 0; c < 3; c++) out[c][i] = a.skin[c] + (b.skin[c] - a.skin[c]) * f;
  }
  return out;
}

const mean = (x: ArrayLike<number>) => Array.prototype.reduce.call(x, (a, b) => (a as number) + (b as number), 0) as number / x.length;
const spread = (x: Float64Array) => {
  const m = mean(x);
  return Math.sqrt(mean(x.map((v) => (v - m) ** 2)));
};

/** One signal that follows the blood and not the brightness. */
function blood([r, g, b]: Float64Array[]): Float64Array {
  const size = Math.round(WINDOW_S * HZ);
  const out = new Float64Array(r.length);
  for (let from = 0; from + size <= r.length; from++) {
    const [rn, gn, bn] = [r, g, b].map((c) => {
      const part = c.subarray(from, from + size);
      const m = mean(part);
      return part.map((v) => v / m);
    });
    const x = gn.map((v, i) => v - bn[i]);
    const y = gn.map((v, i) => v + bn[i] - 2 * rn[i]);
    const across = spread(y);
    const alpha = across > 0 ? spread(x) / across : 0;
    const h = x.map((v, i) => v + alpha * y[i]);
    const m = mean(h);
    for (let i = 0; i < size; i++) out[from + i] += h[i] - m;
  }
  return out;
}

/** The strongest speed, and the share of all power that lies around it. */
function strongest(signal: Float64Array): { rate: number; share: number } {
  const n = signal.length;
  const m = mean(signal);
  const faded = signal.map((v, i) => (v - m) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1))));
  const speeds: number[] = [];
  for (let bpm = LOWEST - NEAR; bpm <= HIGHEST + NEAR; bpm += STEP) speeds.push(bpm);
  const power = speeds.map((bpm) => {
    const turn = (2 * Math.PI * bpm) / 60 / HZ;
    let re = 0;
    let im = 0;
    for (let i = 0; i < n; i++) {
      re += faded[i] * Math.cos(turn * i);
      im += faded[i] * Math.sin(turn * i);
    }
    return re * re + im * im;
  });
  const top = power.indexOf(Math.max(...power));
  const total = power.reduce((a, b) => a + b, 0);
  const near = power.reduce((sum, p, i) => sum + (Math.abs(speeds[i] - speeds[top]) <= NEAR ? p : 0), 0);
  return { rate: speeds[top], share: total > 0 ? near / total : 0 };
}

/** Beats a minute, or null when no clear pulse was found. */
export function readPulse(samples: readonly Sample[], clear = CLEAR): number | null {
  const long = samples.length > 1 ? samples[samples.length - 1].t - samples[0].t : 0;
  if (long < SECONDS * 0.95 || samples.length < long * FEWEST_FPS) return null;
  if (samples.some((s, i) => (i && s.t - samples[i - 1].t > 0.5) || s.skin.some((v) => !(v > 0)))) return null;
  const signal = blood(even(samples));
  const { rate, share } = strongest(signal);
  if (share < clear || rate < LOWEST || rate > HIGHEST) return null;
  const part = Math.round(signal.length * 0.6);
  const ends = [signal.slice(0, part), signal.slice(-part)].map((p) => strongest(p).rate);
  return ends.every((e) => Math.abs(e - rate) <= PARTS_APART) ? Math.round(rate) : null;
}
