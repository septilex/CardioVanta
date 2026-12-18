/** The drawn heartbeat: P wave, QRS, ST segment and T wave on a grid where MM units are one millimetre. */
export type Slope = "up" | "flat" | "down";

export const MM = 14;
export const BASELINE = MM * 11;
const J_X = 152;
const ST_END_X = 232;
/** Where the drop is measured: a little after the J point, as on a real trace. */
export const MEASURE_X = 196;

export function beat(mm: number, slope: Slope) {
  const measureY = BASELINE + mm * MM;
  // How much the segment rises or falls on either side of the measuring point; gentler for a small drop.
  const tilt = slope === "flat" ? 0 : (slope === "up" ? -1 : 1) * Math.min(1, 0.35 + mm * 0.3) * MM;
  const along = (x: number) => measureY + (tilt * (x - MEASURE_X)) / (MEASURE_X - J_X);
  const j = { x: J_X, y: along(J_X) };
  const end = along(ST_END_X);
  const sWave = Math.max(BASELINE + 2.6 * MM, j.y + 0.8 * MM);
  const path = [
    `M0 ${BASELINE}H40`,
    `C50 ${BASELINE} 54 ${BASELINE - 1.6 * MM} 64 ${BASELINE - 1.6 * MM}S78 ${BASELINE} 88 ${BASELINE}`,
    `H108L115 ${BASELINE + MM}L128 ${BASELINE - 9 * MM}L142 ${sWave}L${j.x} ${j.y}`,
    `L${ST_END_X} ${end}`,
    `C252 ${end} 264 ${BASELINE - 3 * MM} 286 ${BASELINE - 3 * MM}`,
    `S316 ${BASELINE} 334 ${BASELINE}H434`,
  ].join("");
  return { path, j, measureY };
}
