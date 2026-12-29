/**
 * Finds the heartbeats in an ECG and the heart rate, or stays silent when the leads do not agree.
 *
 * The idea is from HeartPy (Paul van Gent, MIT, docs/licenses/heart-repos.md): a moving average is raised step by step,
 * and the height that gives the steadiest possible rhythm is kept. The code is our own. Two things are added for an ECG:
 * the steep part of each beat is brought out first, so that the round T wave after it is not counted, and every lead is
 * also read alone, to check the count.
 */
const RAISES = [0.02, 0.04, 0.07, 0.1, 0.14, 0.18, 0.22, 0.27, 0.32, 0.37, 0.42, 0.47]; // times the height of a typical beat
const BEAT_IN_S = 2; // long enough to hold a beat of the slowest rhythm
const AVERAGE_S = 0.75;
const APART_S = 0.27; // two beats are never closer than this
const SAME_S = 0.1; // two leads mean the same beat when they are this close
const LOWEST = 30;
const HIGHEST = 200;
const FEWEST_BEATS = 4;
const RATE_APART = 5;
const UNEVEN = 0.15;

export interface Beats {
  /** When each beat is, in samples. */
  at: number[];
  /** Beats a minute, from the first beat to the last. */
  rate: number;
}

/** Each sample replaced by the mean of the `width` samples around it (fewer at the ends). */
function average(x: Float64Array, width: number): Float64Array {
  const half = Math.max(0, Math.round((width - 1) / 2));
  const sums = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i++) sums[i + 1] = sums[i] + x[i];
  return x.map((_, i) => {
    const from = Math.max(0, i - half);
    const to = Math.min(x.length, i + half + 1);
    return (sums[to] - sums[from]) / (to - from);
  });
}

/** How steep a lead is around each sample, with a mean of 1; null for a lead that does not move. */
function steepness(lead: ArrayLike<number>, hz: number): Float64Array | null {
  const step = Math.max(1, Math.round(hz * 0.02));
  const slope = Float64Array.from(lead, (_, i) => Math.abs((lead[Math.min(lead.length - 1, i + step)] ?? 0) - (lead[Math.max(0, i - step)] ?? 0)));
  const smooth = average(slope, hz * 0.09);
  const mean = smooth.reduce((a, b) => a + b, 0) / smooth.length;
  return mean > 0 && Number.isFinite(mean) ? smooth.map((v) => v / mean) : null;
}

const rateOf = (at: readonly number[], hz: number) => (60 * hz * (at.length - 1)) / (at[at.length - 1] - at[0]);
const gapsOf = (at: readonly number[]) => at.slice(1).map((t, i) => t - at[i]);

/** Whether one gap between beats is clearly longer or shorter than the usual one. */
export function uneven(at: readonly number[]): boolean {
  const gaps = gapsOf(at).sort((a, b) => a - b);
  const usual = (gaps[(gaps.length - 1) >> 1] + gaps[gaps.length >> 1]) / 2;
  return gaps[0] < usual * (1 - UNEVEN) || gaps[gaps.length - 1] > usual * (1 + UNEVEN);
}

function find(steep: Float64Array, hz: number): Beats | null {
  const base = average(steep, hz * AVERAGE_S);
  const highest: number[] = [];
  for (let i = 0; i < steep.length; i += BEAT_IN_S * hz) highest.push(steep.subarray(i, i + BEAT_IN_S * hz).reduce((a, b) => Math.max(a, b), 0));
  const typical = highest.sort((a, b) => a - b)[highest.length >> 1];
  let best: Beats | null = null;
  let least = Infinity;
  for (const share of RAISES) {
    const raise = share * typical;
    const at: number[] = [];
    for (let i = 0; i < steep.length; i++) {
      if (steep[i] <= base[i] + raise) continue;
      let top = i;
      for (; i < steep.length && steep[i] > base[i] + raise; i++) if (steep[i] > steep[top]) top = i;
      const last = at[at.length - 1];
      if (last === undefined || top - last >= APART_S * hz) at.push(top);
      else if (steep[top] > steep[last]) at[at.length - 1] = top;
    }
    if (at.length < FEWEST_BEATS) continue;
    const rate = rateOf(at, hz);
    if (rate < LOWEST || rate > HIGHEST) continue;
    // The spread of the gaps against their mean, so that a slow rhythm is not at a disadvantage.
    const gaps = gapsOf(at);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const spread = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length) / mean;
    if (spread < least) {
      least = spread;
      best = { at, rate };
    }
  }
  return best;
}

/** Whether a lead read alone has the same beats; one more or one fewer is allowed. */
function agrees(alone: Beats | null, all: Beats, hz: number): boolean {
  if (!alone || Math.abs(alone.rate - all.rate) > RATE_APART) return false;
  const lost = (from: Beats, by: Beats) => from.at.filter((t) => !by.at.some((o) => Math.abs(o - t) <= SAME_S * hz)).length;
  return lost(alone, all) <= 1 && lost(all, alone) <= 1;
}

/** The beats all leads show together, or null unless more than half of the leads show the same ones alone. */
export function findBeats(leads: readonly ArrayLike<number>[], hz: number): Beats | null {
  const steep = leads.map((lead) => steepness(lead, hz)).filter((s) => s !== null);
  if (!steep.length) return null;
  const all = find(steep[0].map((_, i) => steep.reduce((sum, s) => sum + s[i], 0) / steep.length), hz);
  return all && steep.filter((s) => agrees(find(s, hz), all, hz)).length * 2 > leads.length ? all : null;
}
