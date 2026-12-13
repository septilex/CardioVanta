/**
 * The one colour source for the Heart Explorer: the 3D model's materials and the structure list's colour dots both
 * read from here, so the two cannot disagree.
 *
 * Colours follow the usual teaching convention: vessels carrying oxygenated blood red, deoxygenated blood blue, cardiac
 * veins blue-violet and heart muscle a muted red-brown. They are illustrative educational conventions, not the natural
 * tissue colours of a living heart. The values are the approved Phase 2B palette, unchanged.
 */
import type { AnatomyStructure } from "../types";

export const PALETTE = {
  /** Heart muscle, slightly different per chamber so neighbouring chambers stay distinguishable. */
  chamber: {
    "right-atrium": "#9d5149",
    "left-atrium": "#94473f",
    "right-ventricle": "#8b4039",
    "left-ventricle": "#7e3732",
  } as Record<string, string>,
  /** A chamber not listed above (none today). */
  chamberDefault: "#8b4039",
  /** Aortic root, aorta and its arch branches: oxygenated blood. */
  systemicArtery: "#c4675d",
  /** Pulmonary veins: oxygenated blood returning from the lungs. */
  pulmonaryVein: "#b95a50",
  /** Pulmonary trunk, pulmonary arteries and venae cavae: deoxygenated blood. */
  deoxygenatedVessel: "#5c6f9e",
  coronaryArtery: "#cf4538",
  cardiacVein: "#6d64a6",
} as const;

export type ColourRole =
  | "chamber"
  | "systemicArtery"
  | "pulmonaryVein"
  | "deoxygenatedVessel"
  | "coronaryArtery"
  | "cardiacVein";

/** Which convention a structure's colour follows. */
export function colourRole(structure: Pick<AnatomyStructure, "id" | "category">): ColourRole {
  const { id, category } = structure;
  if (category === "chamber") return "chamber";
  if (category === "coronary-artery") return "coronaryArtery";
  if (category === "cardiac-vein") return "cardiacVein";
  if (id === "pulmonary-trunk" || id.endsWith("pulmonary-artery") || id.endsWith("vena-cava")) return "deoxygenatedVessel";
  if (id.endsWith("pulmonary-vein")) return "pulmonaryVein";
  return "systemicArtery";
}

/** The structure's colour as an sRGB hex string, for the model's material and the list's colour dot alike. */
export function structureColour(structure: Pick<AnatomyStructure, "id" | "category" | "colour">): string {
  // The realism heart carries its own natural-looking tissue colours.
  if (structure.colour) return structure.colour;
  const role = colourRole(structure);
  if (role === "chamber") return PALETTE.chamber[structure.id] ?? PALETTE.chamberDefault;
  return PALETTE[role];
}
