/**
 * The unified Heart Explorer's navigation and content model. One canonical heart (anatomy v3); every section, label,
 * thumbnail and panel addresses structures by the manifest's ids, so later modes (internal view, blood flow, relations,
 * wall layers, motion) can attach to the same ids.
 */
import contactsData from "../../../content/anatomy/heart-anatomy-v3.contacts.json";
import { ANATOMY_V3_MANIFEST } from "../../../lib/explorer/manifest";
import type { AnatomyStructure, CutPlane, StructureCategory, ViewerLayer } from "../../../lib/explorer/types";

export const MANIFEST = ANATOMY_V3_MANIFEST;
export const STRUCTURES: AnatomyStructure[] = MANIFEST.structures;
export const BY_ID = new Map(STRUCTURES.map((s) => [s.id, s]));

/** Anatomical navigation (left sidebar). `categories` select the structures a section shows in the strip. */
export type SectionId = "overview" | "chambers" | "valves" | "vessels" | "interior" | "conduction" | "layers" | "blood-flow" | "relations";

export interface SectionDef {
  id: SectionId;
  label: string;
  categories?: StructureCategory[];
  /** Layers the section turns on so its structures can be seen. */
  showLayers?: ViewerLayer[];
  /** Not built yet: shown as Coming soon, not selectable. */
  soon?: string;
}

export const SECTIONS: SectionDef[] = [
  { id: "overview", label: "Overview", categories: ["chamber", "great-vessel", "valve", "septum"] },
  { id: "chambers", label: "Chambers", categories: ["chamber", "septum"] },
  { id: "valves", label: "Valves", categories: ["valve", "fibrous"] },
  { id: "vessels", label: "Vessels", categories: ["great-vessel", "coronary-artery", "cardiac-vein"] },
  { id: "interior", label: "Interior", categories: ["internal"] },
  { id: "conduction", label: "Conduction", categories: ["conduction"], showLayers: ["conduction"] },
  { id: "layers", label: "Layers", categories: ["fat", "pericardium"] },
  { id: "blood-flow", label: "Blood Flow", soon: "Blood moving through the chambers and valves of this heart." },
  { id: "relations", label: "Relations", soon: "Neighbouring structures highlighted in the 3D view." },
];

export const SECTION_OF_CATEGORY: Record<StructureCategory, SectionId> = {
  chamber: "chambers",
  septum: "chambers",
  valve: "valves",
  fibrous: "valves",
  "great-vessel": "vessels",
  "coronary-artery": "vessels",
  "cardiac-vein": "vessels",
  internal: "interior",
  conduction: "conduction",
  fat: "layers",
  pericardium: "layers",
};

export function sectionStructures(section: SectionDef): AnatomyStructure[] {
  if (!section.categories) return [];
  // Overview: the parts a newcomer looks for first, in a fixed teaching order.
  if (section.id === "overview") return OVERVIEW_ORDER.map((id) => BY_ID.get(id)).filter((s): s is AnatomyStructure => !!s);
  return STRUCTURES.filter((s) => section.categories!.includes(s.category));
}

const OVERVIEW_ORDER = [
  "left-ventricle",
  "right-ventricle",
  "left-atrium",
  "right-atrium",
  "ascending-aorta",
  "pulmonary-trunk",
  "superior-vena-cava",
  "inferior-vena-cava",
  "mitral-anterior-leaflet",
  "tricuspid-anterior-leaflet",
  "aortic-cusp-a",
  "pulmonary-cusp-a",
  "interventricular-septum",
  "interatrial-septum",
];

/** The anatomical labels drawn on the whole heart (short names, as a teacher would point). */
export const OVERVIEW_LABELS: { id: string; label: string }[] = [
  { id: "ascending-aorta", label: "Aorta" },
  { id: "pulmonary-trunk", label: "Pulmonary trunk" },
  { id: "superior-vena-cava", label: "Superior vena cava" },
  { id: "right-atrium", label: "Right atrium" },
  { id: "left-atrium", label: "Left atrium" },
  { id: "right-ventricle", label: "Right ventricle" },
  { id: "left-ventricle", label: "Left ventricle" },
];

/** Short display names for the strip and labels (the manifest names stay the full, precise names). */
export function shortName(s: AnatomyStructure): string {
  return s.name.replace(/\s*\((?:free wall|beginning|thoracic end)\)$/i, "");
}

export const CATEGORY_NAMES: Record<StructureCategory, string> = {
  chamber: "Chamber",
  septum: "Septum",
  valve: "Valve",
  fibrous: "Fibrous skeleton",
  "great-vessel": "Great vessel",
  "coronary-artery": "Coronary artery",
  "cardiac-vein": "Cardiac vein",
  internal: "Internal structure",
  conduction: "Conduction system (schematic)",
  fat: "Epicardial fat",
  pericardium: "Pericardium",
};

/** Optional layers, which hidden-by-default parts belong to, and how they are named. */
export const LAYER_DEFS: { id: ViewerLayer; label: string; note?: string }[] = [
  { id: "fat", label: "Epicardial fat" },
  { id: "coronary", label: "Coronary vessels" },
  { id: "conduction", label: "Conduction system", note: "Schematic placement from references" },
  { id: "pericardium", label: "Pericardium" },
];

export const LAYER_OF_CATEGORY: Partial<Record<StructureCategory, ViewerLayer>> = {
  fat: "fat",
  "coronary-artery": "coronary",
  "cardiac-vein": "coronary",
  conduction: "conduction",
  pericardium: "pericardium",
};

/** Whole-heart cuts (Cross-Section). The wording is the existing viewer's, describing exactly what each cut removes. */
export const CUTS: { id: CutPlane; label: string; text: string }[] = [
  { id: "four-chamber", label: "Four-chamber", text: "Cut along the long axis through all four chambers." },
  { id: "short-axis", label: "Short-axis", text: "Cut across both ventricles at the papillary muscles, seen from the base." },
  { id: "valve-plane", label: "Valve plane", text: "The atria and arterial roots removed to show the four valves from above." },
];

/** Viewing modes (right panel tabs). Modes with `soon` are not built yet and say so. */
export type ModeId = "3d" | "internal" | "cross-section" | "blood-flow" | "relations";
export const MODES: { id: ModeId; label: string; soon?: string }[] = [
  { id: "3d", label: "3D View" },
  { id: "internal", label: "Internal View", soon: "A guided camera inside each chamber of this heart." },
  { id: "cross-section", label: "Cross-Section" },
  { id: "blood-flow", label: "Blood Flow", soon: "Blood moving through the chambers and valves." },
  { id: "relations", label: "Relations", soon: "Neighbouring structures highlighted in the 3D view." },
];

/** Information tabs. */
export type InfoTab = "overview" | "anatomy" | "blood-supply" | "relations" | "clinical";
export const INFO_TABS: { id: InfoTab; label: string; short?: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "anatomy", label: "Anatomy" },
  { id: "blood-supply", label: "Blood Supply" },
  { id: "relations", label: "Mesh proximity", short: "Proximity" },
  { id: "clinical", label: "Clinical Relevance", short: "Clinical" },
];

/** Structures that touch in this model (measured, see heart-anatomy-v3.contacts.json), largest contact first. */
const CONTACTS = (contactsData as { contacts: Record<string, { id: string; vertices: number }[]> }).contacts;
export const CONTACT_METHOD = (contactsData as { method: string }).method;

/**
 * The measurement counts vertices of one part near the other, so a small part can reach the threshold against a large
 * one but not the reverse. Touching is mutual: take both directions and rank by the larger count.
 */
const MUTUAL = (() => {
  const best = new Map<string, Map<string, number>>();
  const add = (a: string, b: string, n: number) => {
    const row = best.get(a) ?? new Map<string, number>();
    row.set(b, Math.max(row.get(b) ?? 0, n));
    best.set(a, row);
  };
  for (const [id, list] of Object.entries(CONTACTS)) for (const c of list) {
    add(id, c.id, c.vertices);
    add(c.id, id, c.vertices);
  }
  return best;
})();

export function contactsOf(id: string): AnatomyStructure[] {
  return [...(MUTUAL.get(id) ?? new Map<string, number>())]
    .sort((a, b) => b[1] - a[1])
    .map(([other]) => BY_ID.get(other))
    .filter((s): s is AnatomyStructure => !!s);
}

/**
 * Geometry measured on this 3D mesh (docs/heart-anatomy-v3/CHECKLIST.md). These describe the teaching model, not a
 * patient or a physiological normal, and the interface always shows them apart from anatomical facts.
 */
export const MODEL_MEASUREMENTS: Record<string, { label: string; value: string }[]> = {
  "left-ventricle": [{ label: "Mesh free-wall thickness (median)", value: "9.0 mm" }],
  "right-ventricle": [{ label: "Mesh free-wall thickness (median)", value: "3.4 mm" }],
};

export const MODEL_GEOMETRY_NOTE =
  "Measured on this composite 3D mesh. These describe the teaching model, not physiological or clinical values.";

export const PROXIMITY_NOTE =
  "Mesh proximity in this composite model, not an established anatomical relationship: parts can come within 0.5 mm here because of how the model was built, and true anatomical relations are not listed.";

/** Every structure has a rendered thumbnail of its Inspect view (public/explorer/thumbs/<id>.png). */
export const thumbOf = (id: string) => `/explorer/thumbs/${id}.png`;
export const cutThumbOf = (id: CutPlane) => `/explorer/thumbs/cut-${id}.png`;
