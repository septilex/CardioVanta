/** Heartbeats as our server finds them with HeartPy's code (backend/app/services/heartpy_beats.py). */
export interface Beats {
  /** When each beat is, in samples. */
  at: number[];
  /** Beats a minute. */
  rate: number;
}
const UNEVEN = 0.15;

/** Whether one gap between beats is clearly longer or shorter than the usual one. */
export function uneven(at: readonly number[]): boolean {
  const gaps = at.slice(1).map((t, i) => t - at[i]).sort((a, b) => a - b);
  const usual = (gaps[(gaps.length - 1) >> 1] + gaps[gaps.length >> 1]) / 2;
  return gaps[0] < usual * (1 - UNEVEN) || gaps[gaps.length - 1] > usual * (1 + UNEVEN);
}
