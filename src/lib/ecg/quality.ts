import { HZ, LEADS, SAMPLES } from "./model";

/**
 * Why an ECG must not be read, or null. The model always answers, even for a flat line (63% for "any infarct"), so
 * unusable recordings are stopped here. On the 19,601 PTB-XL ECGs outside the test fold these limits refuse 3.
 * They catch missing and dead leads, not every kind of noise and not swapped electrodes.
 */
const STILL_UV = 2; // two samples this close count as no movement
const STILL_SECONDS = 1;
const SMALLEST_UV = 100; // a lead that never spans 0.1 mV carries no readable heartbeat

export function unreadable(ecg: ArrayLike<number>): string | null {
  if (ecg.length !== LEADS.length * SAMPLES) return "This is not a 10-second ECG with all 12 leads.";
  const dead: string[] = [];
  for (let lead = 0; lead < LEADS.length; lead++) {
    let low = Infinity;
    let high = -Infinity;
    let still = 0;
    let longest = 0;
    for (let t = 0; t < SAMPLES; t++) {
      const v = ecg[lead * SAMPLES + t];
      if (!Number.isFinite(v)) return `Lead ${LEADS[lead]} has missing values.`;
      low = Math.min(low, v);
      high = Math.max(high, v);
      still = t && Math.abs(v - ecg[lead * SAMPLES + t - 1]) <= STILL_UV ? still + 1 : 0;
      longest = Math.max(longest, still);
    }
    if (high - low < SMALLEST_UV || longest >= STILL_SECONDS * HZ) dead.push(LEADS[lead]);
  }
  if (!dead.length) return null;
  return dead.length === 1 ? `Lead ${dead[0]} has no signal.` : `These leads have no signal: ${dead.join(", ")}.`;
}
