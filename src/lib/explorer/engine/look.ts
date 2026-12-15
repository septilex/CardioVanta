/**
 * Lighting and material settings for the Heart Explorer, in one place. Pure data and helpers (no three.js), so they
 * can be tested and documented. Colours are in palette.ts.
 *
 * Starting points came from the Phase 2B.2 benchmark (key light ~50° left and ~40° up, one soft 1024 shadow map
 * fitted to the heart, fill ~0.4, environment ~0.28, key ~2.6, softer clearcoat); the values below were tuned on
 * screenshots of the live viewer.
 */
import type { AnatomyStructure, StructureCategory } from "../types";

export const LOOK = {
  exposure: 1.05,
  /** On a light page the same exposure reads as dull and dark against the ivory. */
  exposureLight: 1.5,
  environmentIntensity: 0.28,
  /** The realism heart: its tissue materials strengthen reflections themselves (realism/tissue.ts), not the diffuse. */
  realism: { environmentIntensity: 0.3 },
  /** Rides with the camera, so every side of the heart is lit the same way. The only light that casts shadows. */
  key: { colour: 0xfff4ea, intensity: 2.6, azimuthLeftDeg: 50, elevationDeg: 40 },
  /** Back light that separates the silhouette from the dark stage. No shadows. */
  rim: { colour: 0xe8ecff, intensity: 1.4, position: [1.6, 0.8, -1.4] as [number, number, number] },
  fill: { sky: 0xf4ece6, ground: 0x2a2225, intensity: 0.4 },
  shadow: {
    mapSize: 1024,
    /** PCF filter radius in shadow-map texels: soft contact shadows, not hard edges. */
    radius: 4,
    /** Depth bias, in the light's depth units. */
    bias: -0.0002,
    /**
     * Offset along the surface normal, as a fraction of the model's bounding radius. Large enough that faceted tubes
     * (the pulmonary arteries) do not show a stepped self-shadow edge; small enough that contact shadows stay attached.
     */
    normalBiasPerRadius: 0.008,
    /** Extra room around the heart's light-space bounds, as a fraction of the bounding radius. */
    marginPerRadius: 0.03,
    /** Shadow strength (1 = full); kept below 1 so shadowed surfaces stay readable. */
    intensity: 0.85,
  },
  /** Albedo factor for the inside of chamber and great-vessel walls, seen through vessel openings. */
  innerWallShade: 0.45,
  material: {
    chamber: { roughness: 0.6, clearcoat: 0.15, clearcoatRoughness: 0.45 },
    vessel: { roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.45 },
  },
} as const;

/** Unit direction from the view target toward the key light, in camera space (x right, y up, z toward the viewer). */
export function keyLightDirection(): [number, number, number] {
  const az = (LOOK.key.azimuthLeftDeg * Math.PI) / 180;
  const el = (LOOK.key.elevationDeg * Math.PI) / 180;
  return [-Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
}

export function materialSettings(category: StructureCategory) {
  return category === "chamber" ? LOOK.material.chamber : LOOK.material.vessel;
}

/**
 * Whether the inside of a structure's walls is darkened. Only chambers and great vessels: their source meshes are wound
 * consistently outward (checked edge by edge), and their openings are large enough to see into. The coronary arteries
 * and cardiac veins are left alone: their openings are too small to matter, and part of the left coronary artery's
 * source mesh is wound inward, which would show as dark patches.
 */
export function darkensInnerWalls(structure: Pick<AnatomyStructure, "category">): boolean {
  return structure.category === "chamber" || structure.category === "great-vessel";
}
