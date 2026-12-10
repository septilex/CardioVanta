/**
 * Flat-colour IDs for the coverage render: structure k (1-based; 0 is background) is drawn in one exact 8-bit colour.
 * Each channel steps in multiples of 8 so a value survives 8-bit storage and rounding with room to spare; red holds
 * k % 32 and green holds the next digit, so up to 1023 structures stay exact (red alone stopped at 31).
 */
export const PICK_ID_STEP = 8;
const PER_CHANNEL = 256 / PICK_ID_STEP; // 32 values per channel
export const MAX_PICK_ID = PER_CHANNEL * PER_CHANNEL - 1;

/** Channel values (0–1, linear) for structure k. */
export function encodePickId(k: number): [number, number, number] {
  if (!Number.isInteger(k) || k < 1 || k > MAX_PICK_ID) throw new RangeError(`pick id ${k} is out of range`);
  return [((k % PER_CHANNEL) * PICK_ID_STEP) / 255, (Math.floor(k / PER_CHANNEL) * PICK_ID_STEP) / 255, 0];
}

/** Structure k from the 8-bit red and green values read back from the render target; 0 means background. */
export function decodePickId(red: number, green: number): number {
  return Math.round(red / PICK_ID_STEP) + PER_CHANNEL * Math.round(green / PICK_ID_STEP);
}
