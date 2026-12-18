/**
 * The unified Heart Explorer's navigation and content model. One canonical heart (anatomy v3); every category, label,
 * and panel row addresses structures by the manifest's ids.
 */
import contactsData from "../../../content/anatomy/heart-anatomy-v3.contacts.json";
import viewsData from "../../../content/anatomy/heart-anatomy-v3.views.json";
import { ANATOMY_V3_MANIFEST } from "../../../lib/explorer/manifest";
import type { AnatomyStructure, ChamberId, CutPlane, StructureCategory, ViewerLayer, WholeHeartCut } from "../../../lib/explorer/types";

export const MANIFEST = ANATOMY_V3_MANIFEST;
export const STRUCTURES: AnatomyStructure[] = MANIFEST.structures;
export const BY_ID = new Map(STRUCTURES.map((s) => [s.id, s]));

/** The structure tree. Between them the groups list every structure of the heart exactly once. */
export type SectionId = "chambers" | "valves" | "great-vessels" | "coronary-arteries" | "cardiac-veins" | "septa" | "inside" | "around";

export interface SectionDef {
  id: SectionId;
  label: string;
  /** Listed in this order; a group's label is shown only when the section has more than one group. */
  groups: { label: string; category: StructureCategory }[];
}

export const SECTIONS: SectionDef[] = [
  { id: "chambers", label: "Chambers", groups: [{ label: "Chambers", category: "chamber" }] },
  {
    id: "valves",
    label: "Valves",
    groups: [
      { label: "Valves", category: "valve" },
      { label: "Fibrous skeleton", category: "fibrous" },
    ],
  },
  { id: "great-vessels", label: "Great vessels", groups: [{ label: "Great vessels", category: "great-vessel" }] },
  { id: "coronary-arteries", label: "Coronary arteries", groups: [{ label: "Coronary arteries", category: "coronary-artery" }] },
  { id: "cardiac-veins", label: "Cardiac veins", groups: [{ label: "Cardiac veins", category: "cardiac-vein" }] },
  { id: "septa", label: "Septa", groups: [{ label: "Septa", category: "septum" }] },
  {
    id: "inside",
    label: "Inside the chambers",
    groups: [
      { label: "Muscles and ridges", category: "internal" },
      { label: "Conduction system (schematic)", category: "conduction" },
    ],
  },
  {
    id: "around",
    label: "Around the heart",
    groups: [
      { label: "Epicardial fat", category: "fat" },
      { label: "Pericardium", category: "pericardium" },
    ],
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

/** The layer a structure belongs to. A layer that is hidden by default is shown while one of its structures is selected. */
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

/** The view switch under the heart. */
export type ModeId = "outside" | "inside" | "cut";
export const MODES: { id: ModeId; label: string }[] = [
  { id: "outside", label: "Outside" },
  { id: "inside", label: "Inside" },
  { id: "cut", label: "Cut" },
];
export const modeOf = (plane: CutPlane | null): ModeId => (!plane ? "outside" : plane.startsWith("inside-") ? "inside" : "cut");

/** Inside: each chamber opened on this same heart, and the parts in it offered under "Inside it". */
export interface InteriorDef {
  id: ChamberId;
  label: string;
  /** What the opening shows. */
  text: string;
  parts: { id: string; label: string }[];
}

export const INTERIOR: InteriorDef[] = [
  {
    id: "right-atrium",
    label: "Right atrium",
    text: "The outer wall is removed. You are looking at the septum between the atria and down to the tricuspid valve.",
    parts: [
      { id: "tricuspid-anterior-leaflet", label: "Tricuspid valve" },
      { id: "fossa-ovalis", label: "Fossa ovalis" },
      { id: "crista-terminalis", label: "Crista terminalis" },
      { id: "ra-pectinate-muscles", label: "Pectinate muscles" },
      { id: "eustachian-valve", label: "Eustachian valve" },
    ],
  },
  {
    id: "right-ventricle",
    label: "Right ventricle",
    text: "The front wall is removed. The tricuspid valve is on the left, the outflow to the pulmonary valve at the top.",
    parts: [
      { id: "tricuspid-anterior-leaflet", label: "Tricuspid valve" },
      { id: "moderator-band", label: "Moderator band" },
      { id: "rv-septal-papillary-muscle", label: "Papillary muscles" },
      { id: "supraventricular-crest", label: "Supraventricular crest" },
      { id: "pulmonary-cusp-b", label: "Pulmonary valve" },
    ],
  },
  {
    id: "left-atrium",
    label: "Left atrium",
    text: "The back wall is removed. The wall is smooth, and the mitral valve lies ahead of you.",
    parts: [
      { id: "mitral-anterior-leaflet", label: "Mitral valve" },
      { id: "foramen-ovale-valve", label: "Valve of the foramen ovale" },
      { id: "la-pectinate-muscles", label: "Pectinate muscles" },
    ],
  },
  {
    id: "left-ventricle",
    label: "Left ventricle",
    text: "The outer wall is removed. The two papillary muscles anchor the mitral valve; the smooth outflow leads up to the aortic valve.",
    parts: [
      { id: "mitral-posterior-leaflet", label: "Mitral valve" },
      { id: "lv-papillary-muscle-a", label: "Papillary muscles" },
      { id: "mitral-chordae-tendineae", label: "Chordae tendineae" },
      { id: "lv-trabeculae", label: "Trabeculae" },
      { id: "aortic-cusp-a", label: "Aortic valve" },
    ],
  },
];

/** How much of each inner structure every opened view shows, measured on this model (tools/heart-anatomy-v3/explorer/views.mjs). */
const VIEW_PIXELS = (viewsData as { views: Record<string, Partial<Record<CutPlane, number>>> }).views;
/** Fewer visible pixels than this (in a 1440 × 900 window) and a view does not count as showing the structure. */
const SHOWN_PIXELS = 40;

/**
 * The Inside or Cut view that shows a structure best, or null when none does (or it belongs to the outside).
 * `room` is preferred when it shows the structure at all; an opened chamber is preferred to a flat cut.
 */
export function viewOf(id: string, room?: ChamberId): CutPlane | null {
  if (INTERIOR.some((r) => r.id === id)) return `inside-${id as ChamberId}`;
  const pixels = VIEW_PIXELS[id];
  if (!pixels) return null;
  if (room && (pixels[`inside-${room}`] ?? 0) >= SHOWN_PIXELS) return `inside-${room}`;
  const weight = (v: string) => (v.startsWith("inside-") ? 2.5 : 1);
  const best = (Object.entries(pixels) as [CutPlane, number][]).filter(([, n]) => n >= SHOWN_PIXELS).sort((a, b) => b[1] * weight(b[0]) - a[1] * weight(a[0]))[0];
  return best?.[0] ?? null;
}

/** Structures that lie within the heart, so turning the closed heart never shows them. */
export const isInner = (s: AnatomyStructure) => s.id in VIEW_PIXELS;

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
