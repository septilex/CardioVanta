/**
 * The realism heart's whole-heart cuts besides the left ventricle's short axis (section.ts does the clipping and caps).
 *
 * Four-chamber: the long-axis plane through the left-ventricular apex and the centres of the mitral and tricuspid
 * openings (measured on the v2 model's interior frame, tools/heart-realism/internal.mjs), as in the apical
 * four-chamber view. The part on the viewer's side (anterior-superior) is removed, so all four chambers, both
 * atrioventricular valves and the septa are seen from the front.
 */
const unit = (v: [number, number, number]): [number, number, number] => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};

export const FOUR_CHAMBER = {
  /** Unit normal of the plane, pointing to the removed side (toward the viewer). */
  normal: unit([0.052, 0.886, 0.462]),
  /** A point on the plane (the left-ventricular apex), metres. */
  pointM: [0.05423621088266373, -0.040431007742881775, 0.04555666446685791] as [number, number, number],
  /** Where the camera looks while the cut is shown, metres, and how far away it stands. */
  targetM: [0.004, -0.01, 0.002] as [number, number, number],
  distanceM: 0.33,
  /** How far beyond the plane (toward the viewer) the cut starts its sweep, mm: far enough to cut nothing. */
  offMm: 130,
} as const;

/** Cut-face colours per tissue (section.ts cap groups), in drawing order: later groups are drawn over earlier ones. */
export const CUT_TISSUES = [
  // the studio look only (v3): great-vessel walls are closed surfaces of their own there; drawn under the muscle, so
  // the stretch of a vein wall that runs inside the atrial wall does not show as a ring
  { name: "vessel-wall", colour: "#8f453f" },
  { name: "myocardium", colour: "#7c3731" },
  { name: "fat", colour: "#d6b26c" },
  { name: "coronary-artery", colour: "#c98b84" },
  { name: "cardiac-vein", colour: "#7a6a8e" },
  { name: "valve", colour: "#dcc6b0" },
  { name: "chorda", colour: "#e6d9c8" },
  // anatomy v3 only (no v1/v2 structure has these tissues, so their groups stay empty there)
  { name: "conduction", colour: "#d49a3c" },
  { name: "pericardium", colour: "#cdbfae" },
] as const;
