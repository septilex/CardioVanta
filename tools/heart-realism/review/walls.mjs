// Measures ventricular wall thickness on the voxel model the realism heart is extracted from (the derived walls, before
// trabeculae are added): at three short-axis levels of the left ventricle, rays in the plane from each ventricle's
// cavity centroid. LV free wall and septum from the LV centre; RV free wall from the RV centre, away from the septum.
// Usage: node --max-old-space-size=8000 tools/heart-realism/review/walls.mjs
import { COMPONENTS, heartGrid, loadSource, wallField } from "../stages.mjs";
import { cavityLabels } from "../internal.mjs";
import { LV_APEX_MM } from "../assemble.mjs";
import { V } from "../lib/paths.mjs";

const source = loadSource();
const grid = heartGrid(source);
const wall = wallField(grid, source);
const cav = cavityLabels(grid, wall);
const LV = COMPONENTS.findIndex((c) => c.id === "left-ventricle");
const RV = COMPONENTS.findIndex((c) => c.id === "right-ventricle");
const BASE = [5.085, -3.576, -18.978];
const u = V.norm(V.sub(BASE, LV_APEX_MM));
const e1 = V.norm(V.cross(u, [0, 0, 1]));
const e2 = V.cross(u, e1);
const at = (p) => {
  const ix = p.map((x, k) => Math.round((x - grid.origin[k]) / grid.h));
  if (ix.some((x, k) => x < 0 || x >= grid.n[k])) return null;
  const i = grid.idx(...ix);
  return { solid: wall.field[i] < 0, cav: cav.labels[i] };
};
const median = (a) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : NaN);
const out = [];
for (const frac of [0.3, 0.5, 0.7]) {
  const c = V.add(LV_APEX_MM, V.mul(u, 89.1 * frac));
  // cavity centroids in the plane (within 40 mm)
  const cen = { [LV]: [0, 0, 0, 0], [RV]: [0, 0, 0, 0] };
  for (let a = -60; a <= 60; a += 0.5)
    for (let b = -60; b <= 60; b += 0.5) {
      const p = V.add(c, V.add(V.mul(e1, a), V.mul(e2, b)));
      const s = at(p);
      if (s && !s.solid && cen[s.cav]) {
        cen[s.cav][0] += p[0]; cen[s.cav][1] += p[1]; cen[s.cav][2] += p[2]; cen[s.cav][3]++;
      }
    }
  const centre = (k) => cen[k].slice(0, 3).map((v) => v / cen[k][3]);
  const lvC = centre(LV);
  const rvC = centre(RV);
  const toRV = V.norm(V.sub(rvC, lvC));
  const lvFree = [], septum = [], rvFree = [];
  for (let deg = 0; deg < 360; deg += 5) {
    const ang = (deg * Math.PI) / 180;
    const dir = V.add(V.mul(e1, Math.cos(ang)), V.mul(e2, Math.sin(ang)));
    for (const [from, list, pick] of [[lvC, null, null], [rvC, rvFree, "rv"]]) {
      let t = 0, s = at(from);
      while (s && !s.solid && t < 80) s = at(V.add(from, V.mul(dir, (t += 0.25))));
      const start = t;
      while (s && s.solid && t < 120) s = at(V.add(from, V.mul(dir, (t += 0.25))));
      if (!s) continue;
      const thick = t - start;
      const exitsTo = s.cav;
      const facing = V.dot(dir, toRV);
      if (pick === "rv") {
        if (exitsTo === 255 && facing > 0.3) list.push(thick);
      } else if (exitsTo === RV) septum.push(thick);
      else if (exitsTo === 255 && facing < -0.3) lvFree.push(thick);
    }
  }
  out.push({ level: `${Math.round(frac * 100)}% apex->base`, lvFreeWallMm: median(lvFree), septumMm: median(septum), rvFreeWallMm: median(rvFree), rays: [lvFree.length, septum.length, rvFree.length] });
}
console.log(JSON.stringify(out, null, 1));
