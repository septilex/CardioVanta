/**
 * The unified Heart Explorer's navigation and content model. One canonical heart (anatomy v3); every category, label,
 * thumbnail and panel addresses structures by the manifest's ids, so later modes (internal view, blood flow,
 * wall layers, motion) can attach to the same ids.
 */
import contactsData from "../../../content/anatomy/heart-anatomy-v3.contacts.json";
import { ANATOMY_V3_MANIFEST } from "../../../lib/explorer/manifest";
import type { AnatomyStructure, ChamberId, StructureCategory, ViewerLayer, WholeHeartCut } from "../../../lib/explorer/types";

export const MANIFEST = ANATOMY_V3_MANIFEST;
export const STRUCTURES: AnatomyStructure[] = MANIFEST.structures;
export const BY_ID = new Map(STRUCTURES.map((s) => [s.id, s]));

/** The Heart Anatomy browser: six categories that between them list every structure of the heart. */
export type SectionId = "chambers" | "valves" | "vessels" | "septa" | "muscles" | "layers";

export interface SectionDef {
  id: SectionId;
  label: string;
  /** Listed in this order; a group's label is shown only when the section has more than one group. */
  groups: { label: string; category: StructureCategory }[];
  /** Parts of the section that are not modelled yet. */
  soon?: string;
}

export const SECTIONS: SectionDef[] = [
  { id: "chambers", label: "Chambers", groups: [{ label: "Chambers", category: "chamber" }] },
  { id: "valves", label: "Valves", groups: [{ label: "Valves", category: "valve" }] },
  {
    id: "vessels",
    label: "Major Vessels",
    groups: [
      { label: "Great vessels", category: "great-vessel" },
      { label: "Coronary arteries", category: "coronary-artery" },
      { label: "Cardiac veins", category: "cardiac-vein" },
    ],
  },
  { id: "septa", label: "Septa", groups: [{ label: "Septa", category: "septum" }] },
  {
    id: "muscles",
    label: "Muscles & Structures",
    groups: [
      { label: "Inside the chambers", category: "internal" },
      { label: "Fibrous skeleton", category: "fibrous" },
      { label: "Conduction system (schematic)", category: "conduction" },
    ],
  },
  {
    id: "layers",
    label: "Heart Wall Layers",
    groups: [
      { label: "Epicardial fat", category: "fat" },
      { label: "Pericardium", category: "pericardium" },
    ],
    soon: "Epicardium, myocardium and endocardium as separate layers",
  },
];

export const SECTION_OF_CATEGORY = Object.fromEntries(
  SECTIONS.flatMap((s) => s.groups.map((g) => [g.category, s.id]))
) as Record<StructureCategory, SectionId>;

const CHAMBER_ORDER = ["right-atrium", "right-ventricle", "left-atrium", "left-ventricle"];

export function groupStructures(category: StructureCategory): AnatomyStructure[] {
  const list = STRUCTURES.filter((s) => s.category === category);
  return category === "chamber" ? list.sort((a, b) => CHAMBER_ORDER.indexOf(a.id) - CHAMBER_ORDER.indexOf(b.id)) : list;
}

export const sectionStructures = (section: SectionDef): AnatomyStructure[] => section.groups.flatMap((g) => groupStructures(g.category));

/** The structure shown when the page opens without a ?s= link. */
export const DEFAULT_STRUCTURE = "left-ventricle";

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
export const CUTS: { id: WholeHeartCut; label: string; text: string }[] = [
  { id: "four-chamber", label: "Four-chamber", text: "Cut along the long axis through all four chambers." },
  { id: "short-axis", label: "Short-axis", text: "Cut across both ventricles at the papillary muscles, seen from the base." },
  { id: "valve-plane", label: "Valve plane", text: "The atria and arterial roots removed to show the four valves from above." },
];

/** Viewing modes (the bar under the heart). Modes with `soon` are not built yet and say so. */
export type ModeId = "exterior" | "internal" | "cross-section" | "wall-layers" | "blood-flow";
export const MODES: { id: ModeId; label: string; soon?: string }[] = [
  { id: "exterior", label: "Exterior View" },
  { id: "internal", label: "Internal View" },
  { id: "cross-section", label: "Cross-Section" },
  { id: "wall-layers", label: "Wall Layers", soon: "Epicardium, myocardium and endocardium as separate layers." },
  { id: "blood-flow", label: "Blood Flow", soon: "Blood moving through the chambers and valves of this heart." },
];

/** Internal View: each chamber opened on this same heart, what is named inside it, and what can be shown on its own. */
export interface InteriorPart {
  id: string;
  label: string;
  structures: string[];
}
export interface InteriorDef {
  id: ChamberId;
  label: string;
  /** What the opening shows. */
  text: string;
  labels: { id: string; label: string }[];
  parts: InteriorPart[];
}
const TRICUSPID = ["tricuspid-anterior-leaflet", "tricuspid-posterior-leaflet", "tricuspid-septal-leaflet"];
const MITRAL = ["mitral-anterior-leaflet", "mitral-posterior-leaflet"];
const RV_PAPILLARY = ["rv-anterior-papillary-muscle", "rv-posterior-papillary-muscle", "rv-septal-papillary-muscle"];
const LV_PAPILLARY = ["lv-papillary-muscle-a", "lv-papillary-muscle-b"];

export const INTERIOR: InteriorDef[] = [
  {
    id: "right-atrium",
    label: "Right atrium",
    text: "The outer wall is removed. You are looking at the septum between the atria and down to the tricuspid valve.",
    labels: [
      { id: "right-atrium", label: "Right atrium" },
      { id: "fossa-ovalis", label: "Fossa ovalis" },
      { id: "limbus-fossae-ovalis", label: "Limbus" },
      { id: "ra-pectinate-muscles", label: "Pectinate muscles" },
      { id: "crista-terminalis", label: "Crista terminalis" },
      { id: "tricuspid-septal-leaflet", label: "Tricuspid valve" },
      { id: "coronary-sinus", label: "Coronary sinus" },
      { id: "eustachian-valve", label: "Eustachian valve" },
      { id: "superior-vena-cava", label: "Superior vena cava" },
      { id: "inferior-vena-cava", label: "Inferior vena cava" },
    ],
    parts: [
      { id: "ridges", label: "Muscle ridges", structures: ["crista-terminalis", "ra-pectinate-muscles"] },
      { id: "septum", label: "Atrial septum", structures: ["interatrial-septum", "fossa-ovalis", "limbus-fossae-ovalis"] },
      { id: "valves", label: "Valves", structures: [...TRICUSPID, "tricuspid-annulus", "eustachian-valve", "thebesian-valve"] },
    ],
  },
  {
    id: "right-ventricle",
    label: "Right ventricle",
    text: "The front wall is removed. The tricuspid valve is on the left, the outflow to the pulmonary valve at the top.",
    labels: [
      { id: "right-ventricle", label: "Right ventricle" },
      { id: "tricuspid-anterior-leaflet", label: "Tricuspid valve" },
      { id: "tricuspid-chordae-tendineae", label: "Chordae tendineae" },
      { id: "rv-anterior-papillary-muscle", label: "Anterior papillary muscle" },
      { id: "rv-septal-papillary-muscle", label: "Septal papillary muscle" },
      { id: "rv-trabeculae", label: "Trabeculae carneae" },
      { id: "moderator-band", label: "Moderator band" },
      { id: "supraventricular-crest", label: "Supraventricular crest" },
      { id: "pulmonary-cusp-a", label: "Pulmonary valve" },
    ],
    parts: [
      { id: "valve", label: "Tricuspid valve", structures: [...TRICUSPID, "tricuspid-annulus", "tricuspid-chordae-tendineae", ...RV_PAPILLARY] },
      { id: "chordae", label: "Chordae", structures: ["tricuspid-chordae-tendineae"] },
      { id: "papillary", label: "Papillary", structures: [...RV_PAPILLARY, "moderator-band"] },
      { id: "trabeculae", label: "Trabeculae", structures: ["rv-trabeculae", "moderator-band", "septal-band", "supraventricular-crest"] },
      { id: "outflow", label: "Pulmonary valve", structures: ["pulmonary-cusp-a", "pulmonary-cusp-b", "pulmonary-cusp-c", "pulmonary-nodules", "pulmonary-annulus"] },
    ],
  },
  {
    id: "left-atrium",
    label: "Left atrium",
    text: "The back wall is removed. The wall is smooth, and the mitral valve lies ahead of you.",
    labels: [
      { id: "left-atrium", label: "Left atrium" },
      { id: "mitral-anterior-leaflet", label: "Mitral valve" },
      { id: "interatrial-septum", label: "Atrial septum" },
      { id: "foramen-ovale-valve", label: "Valve of the foramen ovale" },
      { id: "la-pectinate-muscles", label: "Appendage muscles" },
      { id: "left-superior-pulmonary-vein", label: "Left superior pulmonary vein" },
      { id: "left-inferior-pulmonary-vein", label: "Left inferior pulmonary vein" },
      { id: "right-superior-pulmonary-vein", label: "Right superior pulmonary vein" },
      { id: "right-inferior-pulmonary-vein", label: "Right inferior pulmonary vein" },
    ],
    parts: [
      { id: "valve", label: "Mitral valve", structures: [...MITRAL, "mitral-annulus"] },
      { id: "septum", label: "Atrial septum", structures: ["interatrial-septum", "foramen-ovale-valve"] },
      { id: "veins", label: "Pulmonary veins", structures: ["left-superior-pulmonary-vein", "left-inferior-pulmonary-vein", "right-superior-pulmonary-vein", "right-inferior-pulmonary-vein"] },
      { id: "appendage", label: "Appendage muscles", structures: ["la-pectinate-muscles"] },
    ],
  },
  {
    id: "left-ventricle",
    label: "Left ventricle",
    text: "The outer wall is removed. The two papillary muscles anchor the mitral valve; the smooth outflow leads up to the aortic valve.",
    labels: [
      { id: "left-ventricle", label: "Left ventricle" },
      { id: "mitral-anterior-leaflet", label: "Mitral valve" },
      { id: "mitral-chordae-tendineae", label: "Chordae tendineae" },
      ...LV_PAPILLARY.map((id) => ({ id, label: BY_ID.get(id)?.name.replace(/^.*?:\s*/, "").replace(/\s*\(.*\)$/, "") ?? "Papillary muscle" })),
      { id: "lv-trabeculae", label: "Trabeculae carneae" },
      { id: "interventricular-septum", label: "Ventricular septum" },
      { id: "aortic-cusp-a", label: "Aortic valve" },
    ],
    parts: [
      { id: "valve", label: "Mitral valve", structures: [...MITRAL, "mitral-annulus", "mitral-chordae-tendineae", ...LV_PAPILLARY] },
      { id: "chordae", label: "Chordae", structures: ["mitral-chordae-tendineae"] },
      { id: "papillary", label: "Papillary", structures: LV_PAPILLARY },
      { id: "trabeculae", label: "Trabeculae", structures: ["lv-trabeculae"] },
      { id: "septum", label: "Septum", structures: ["interventricular-septum", "membranous-septum"] },
      { id: "outflow", label: "Aortic valve", structures: ["aortic-cusp-a", "aortic-cusp-b", "aortic-cusp-c", "aortic-nodules", "aortic-annulus"] },
    ],
  },
];

/** The four cards under the workspace. A card without `soon` opens something that works today. */
export const LEARN_CARDS: { id: string; title: string; text: string; soon?: string }[] = [
  { id: "inside", title: "Inside the Heart", text: "Explore the four chambers, valves and internal structures." },
  { id: "cycle", title: "Cardiac Cycle", text: "See how the heart beats and pumps blood.", soon: "This heart does not move yet." },
  { id: "flow", title: "Blood Flow", text: "Follow the path of blood through the heart and lungs.", soon: "Blood flow is not shown on this heart yet." },
  { id: "layers", title: "Heart Wall Layers", text: "Explore the epicardium, myocardium and endocardium.", soon: "The wall is still modelled as one layer." },
];
export const cardImageOf = (id: string) => `/explorer/cards/${id}.webp`;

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
export const cutThumbOf = (id: WholeHeartCut) => `/explorer/thumbs/cut-${id}.png`;
