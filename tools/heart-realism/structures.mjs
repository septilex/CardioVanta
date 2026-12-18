// Names, categories, tissue looks and provenance for every structure in the realism heart.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ROOT } from "./stages.mjs";

export const HRA_MANIFEST = JSON.parse(readFileSync(resolve(ROOT, "src/content/anatomy/heart-male.v1.json"), "utf8"));
const hra = new Map(HRA_MANIFEST.structures.map((s) => [s.id, s]));

/** sRGB hex -> linear [r, g, b]. */
export function linear(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => {
    const x = c / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
}

/**
 * Tissue looks (natural-looking, not teaching-convention colours, except that coronary arteries are kept brighter red
 * and veins blue-purple so they stay identifiable). `tint` is the sRGB base colour baked into vertex colours.
 */
export const TISSUE = {
  ventricle: { tint: "#74302d", variation: 0.08 },
  atrium: { tint: "#6f2b33", variation: 0.08 },
  auricle: { tint: "#682732", variation: 0.08 },
  aorta: { tint: "#c99083", variation: 0.05 },
  pulmonaryArtery: { tint: "#b98a8c", variation: 0.05 },
  pulmonaryVein: { tint: "#8f4f5b", variation: 0.05 },
  vena: { tint: "#5a4d6e", variation: 0.06 },
  fat: { tint: "#d8a64a", variation: 0.1 },
  coronaryArtery: { tint: "#c23a2e", variation: 0.04 },
  cardiacVein: { tint: "#4f3f72", variation: 0.04 },
  valve: { tint: "#dcc2ad", variation: 0.05 },
  papillary: { tint: "#83332d", variation: 0.06 },
  chorda: { tint: "#dccbb6", variation: 0.04 },
  endocardium: { tint: "#8a3631", variation: 0.06 },
};

const DERIVED = (id) => ({
  kind: "derived",
  basis: "HRA v1.2 surface (Visible Human Male), re-meshed: smoothed union with neighbouring structures and walls given thickness",
  sourceMeshes: hra.get(id)?.meshes ?? [],
});
export const CONSTRUCTED = (basis, references) => ({ kind: "constructed", basis, ...(references?.length ? { references } : {}) });

const tissueFor = (id) => {
  if (id.endsWith("ventricle")) return "ventricle";
  if (id.endsWith("atrium")) return "atrium";
  if (id === "pulmonary-trunk" || id.endsWith("pulmonary-artery")) return "pulmonaryArtery";
  if (id.endsWith("pulmonary-vein")) return "pulmonaryVein";
  if (id.endsWith("vena-cava")) return "vena";
  return "aorta";
};

/** Structure entry for a structure re-meshed from the HRA source (same id, name and category as the HRA manifest). */
export function derivedStructure(id) {
  const s = hra.get(id);
  return {
    id,
    name: s.name,
    category: s.category,
    source: s.source,
    liftMm: s.liftMm,
    sourceLabels: s.sourceLabels,
    tissue: tissueFor(id),
    provenance: DERIVED(id),
  };
}
