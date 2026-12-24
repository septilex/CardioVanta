/**
 * The left ventricle's walls as regions around its long axis, after the AHA 17-segment model: a third of the way round
 * for the septum, a sixth for the anterior wall, a third for the lateral wall and a sixth for the inferior wall.
 *
 * Angles are in degrees around the axis from apex to base, 0 toward the middle of the septum, positive toward the
 * front. The septum's edges are where this heart's own arteries mark them: the anterior descending artery lies at 35
 * degrees and the posterior descending artery at -84, 119 degrees apart where the AHA model has 120.
 * Approximate teaching regions, not the outline of anyone's damage.
 */
export type HeartWall = "inferior" | "front_septal" | "lateral";

export const WALLS: Record<HeartWall, { from: number; to: number; /** Where the camera looks from. */ view: number }> = {
  front_septal: { from: -85, to: 95, view: 62 }, // septum and anterior wall; the septum itself is inside the heart
  lateral: { from: 95, to: 215, view: 150 },
  inferior: { from: 215, to: 275, view: 245 },
};
/** The order of the shader's three amounts. */
export const WALL_ORDER: readonly HeartWall[] = ["inferior", "front_septal", "lateral"];

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const unit = (a: V3) => scale(a, 1 / Math.hypot(...a));
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export interface WallAxes {
  apex: V3;
  /** Unit vector from apex to base. */
  axis: V3;
  /** Unit vector at 0 degrees (the septum) and at 90 degrees. */
  zero: V3;
  ninety: V3;
}

export function wallAxes(apex: V3, base: V3, septum: V3): WallAxes {
  const axis = unit(sub(base, apex));
  const d = sub(septum, apex);
  const zero = unit(sub(d, scale(axis, dot(d, axis))));
  const side = cross(axis, zero);
  return { apex, axis, zero, ninety: side[1] < 0 ? scale(side, -1) : side }; // the front of the ventricle also faces up
}

/** The angle of a point around the axis, from -85 up to 275 degrees. */
export function wallAngle(p: V3, a: WallAxes): number {
  const d = sub(p, a.apex);
  const deg = (Math.atan2(dot(d, a.ninety), dot(d, a.zero)) * 180) / Math.PI;
  return deg < -85 ? deg + 360 : deg;
}

/** The direction from the heart toward a camera that faces the wall. */
export function wallView(wall: HeartWall, a: WallAxes): V3 {
  const t = (WALLS[wall].view * Math.PI) / 180;
  return [0, 1, 2].map((i) => a.zero[i] * Math.cos(t) + a.ninety[i] * Math.sin(t)) as V3;
}
