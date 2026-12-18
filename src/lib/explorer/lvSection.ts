/**
 * The left ventricle's section plane (Phase B5): where it can go and what to call where it is.
 *
 * The plane is always perpendicular to the ventricle's long axis and is placed by its distance from the apex. The axis
 * and its end points are measured from the served donor mesh by scripts/explorer/lv_section_axis.py, using the clinical
 * convention: from the apex to the centre of the basal opening (the rim where the cavity's inner surface meets the outer
 * surface). The script also checks that the mesh is one closed, consistently wound surface without self-intersections,
 * which a capped cross-section depends on. __tests__/heartLvSection.test.ts re-checks these numbers against the GLB.
 *
 * Model frame: metres, +X toward the body's left, +Y superior, +Z anterior (as in the GLB; there are no node
 * transforms). No three.js here, so the React layer can use it too.
 */

export const LV_SECTION = {
  structureId: "left-ventricle",
  mesh: "VH_M_heart_left_ventricle",
  /** The model these numbers were measured on (heart-male.016ff701e8.glb). */
  assetSha256: "016ff701e8debcfb448cdc56451264d9f8737db8ff3b48f27a1fc26eb95635ad",
  /** Vertex 4070: the vertex furthest toward the apex along the long axis. */
  apexM: [0.05423621088266373, -0.040431007742881775, 0.04555666446685791] as const,
  /** Centroid of the 164 vertices on the basal opening's rim. */
  baseCentreM: [0.005085121862953756, -0.0035764035291788055, -0.018977883950489143] as const,
  /** Apex to the centre of the basal opening. */
  longAxisMm: 89.1,
  /** Apex to the most basal point of the mesh along the axis (the rim of the opening is oblique). */
  extentMm: 100.69,
  /** Closest to the apex at which the cut first meets the cavity (measured in 0.5 mm steps). */
  cavityStartsMm: 15,
  /** Closest to the apex at which the cut, moving toward the base, meets the basal opening (0.5 mm steps). */
  cutMeetsOpeningMm: 91,
  /** Slider range and step, in millimetres from the apex. */
  minMm: 2,
  maxMm: 98,
  stepMm: 1,
  /** Where a new section starts: the middle of the long axis. */
  defaultMm: 45,
} as const;

/** Unit vector along the long axis, from the base toward the apex (the side of the plane that stays visible). */
export function longAxisToApex(): [number, number, number] {
  const [ax, ay, az] = LV_SECTION.apexM;
  const [bx, by, bz] = LV_SECTION.baseCentreM;
  const dx = ax - bx;
  const dy = ay - by;
  const dz = az - bz;
  const length = Math.hypot(dx, dy, dz);
  return [dx / length, dy / length, dz / length];
}

export function clampSectionMm(mm: number): number {
  if (!Number.isFinite(mm)) return LV_SECTION.defaultMm;
  const stepped = Math.round(mm / LV_SECTION.stepMm) * LV_SECTION.stepMm;
  return Math.min(LV_SECTION.maxMm, Math.max(LV_SECTION.minMm, stepped));
}

export type SectionRegion = "apical" | "mid" | "basal" | "opening";

/**
 * Which part of the ventricle the plane is in: thirds of this model's long axis (apex to the centre of the basal
 * opening), and beyond the centre of the opening.
 */
export function sectionRegion(mm: number): SectionRegion {
  const third = LV_SECTION.longAxisMm / 3;
  if (mm <= third) return "apical";
  if (mm <= 2 * third) return "mid";
  if (mm <= LV_SECTION.longAxisMm) return "basal";
  return "opening";
}

export const SECTION_REGION_LABELS: Record<SectionRegion, string> = {
  apical: "Apical third",
  mid: "Mid-ventricular third",
  basal: "Basal third",
  opening: "Level of the basal opening",
};

/** For example "Mid-ventricular third, 45 mm from the apex". */
export function describeSectionPosition(mm: number): string {
  return `${SECTION_REGION_LABELS[sectionRegion(mm)]}, ${Math.round(mm)} mm from the apex`;
}

/** The shape of the cut, measured from the mesh at the current plane (engine/slice.ts). */
export interface SectionShape {
  /** Distance of the plane from the apex, in millimetres. */
  mm: number;
  /** Separate pieces of wall in the cut. */
  solids: number;
  /** Closed holes in the cut: the cavity, enclosed by wall all round. */
  holes: number;
  wallAreaMm2: number;
  holeAreaMm2: number;
}

/** One sentence on what the cut shows, from its measured shape. */
export function describeSectionShape(shape: SectionShape): string {
  if (shape.solids === 0) return "The plane does not cut the left ventricle here.";
  if (shape.holes > 0) return "The cut goes through the wall all the way round the cavity.";
  if (shape.mm < LV_SECTION.longAxisMm / 2) {
    return "Solid wall: in this model the cavity has not begun this close to the apex.";
  }
  return "The cut meets the basal opening, so the wall is open here.";
}
