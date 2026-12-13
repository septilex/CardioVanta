// Fixed review presets for the realism heart refinement (R1–R4). Every stage is captured with exactly these cameras
// and states (capture.mjs), so screenshots can be compared stage to stage. Model frame, millimetres: +X body left,
// +Y superior, +Z anterior.

const add = (p, d, s) => p.map((v, k) => v + d[k] * s);
const unit = (d) => {
  const l = Math.hypot(...d);
  return d.map((v) => v / l);
};
const look = (target, direction, distanceMm) => ({ target, position: add(target, unit(direction), distanceMm) });

/** The left ventricle's long axis (src/lib/explorer/lvSection.ts), mm. */
const APEX = [54.236, -40.431, 45.557];
const BASE = [5.085, -3.576, -18.978];
const TO_APEX = unit(APEX.map((v, k) => v - BASE[k]));
const shortAxisPoint = (mmFromApex) => add(APEX, TO_APEX, -mmFromApex);
/** Normal of the plane through the apex and the mitral and tricuspid valve centres (the four-chamber plane). */
export const FOUR_CHAMBER_NORMAL = unit([0.052, 0.886, 0.462]);

export const PRESETS = [
  { id: "1-anterior", label: "Anterior", camera: look([-6, 18, -2], [0.12, 0.1, 1], 400) },
  { id: "2-posterior", label: "Posterior", camera: look([-6, 18, -2], [-0.15, 0.1, -1], 400) },
  { id: "3-aiv-groove", label: "Close-up of the anterior interventricular groove", camera: look([20, 4, 30], [0.25, 0.2, 1], 125) },
  {
    id: "4-four-chamber",
    label: "Four-chamber cut",
    cut: { plane: "four-chamber" },
    camera: look([4, -10, 2], FOUR_CHAMBER_NORMAL, 330),
  },
  {
    id: "5-short-axis",
    label: "Short-axis section, mid-ventricle",
    inspect: "left-ventricle",
    cut: { plane: "short-axis", mm: 45 },
    camera: look(shortAxisPoint(45), TO_APEX.map((v) => -v), 250),
  },
  {
    id: "6-valve-plane",
    label: "Valve plane from above",
    inspect: "left-ventricle",
    cut: { plane: "short-axis", mm: 98 },
    camera: look(add(shortAxisPoint(92), [-14, 6, 2], 1), TO_APEX.map((v) => -v), 270),
  },
  { id: "7-lv-inspect", label: "Left ventricle in Inspect", inspect: "left-ventricle", camera: look([37.2, -11.5, 9.2], [0.12, 0.1, 1], 300) },
  { id: "8a-flow-chambers", label: "Flow: chambers and vessels", flow: ["chambers"], camera: look([-6, 18, -2], [0.12, 0.1, 1], 400) },
  { id: "8b-flow-coronary", label: "Flow: coronary", flow: ["coronary"], camera: look([-6, 18, -2], [0.12, 0.1, 1], 400) },
];
