/**
 * The Heart Explorer's view state: one small reducer that React owns. The panel, the structure list, the 3D view and
 * the live announcements all read from it; the engine only mirrors it (HeartViewer.select / inspect / section).
 *
 * - overview: nothing selected; the whole heart.
 * - selected: one structure selected; the whole heart, with that structure outlined and the rest dimmed.
 * - inspecting: one structure examined in place; every other structure faded to a ghost, the camera framed on it.
 * - sectioning: while inspecting a structure that can be sectioned, one plane cuts it across its long axis and the cut
 *   face is shown (B5: the left ventricle only; see lvSection.ts and engine/section.ts).
 *
 * Inspecting always keeps the structure selected, so stepping back (Escape or Back) returns to the whole heart with the
 * same selection. A section always belongs to the current inspection: it ends when the inspection ends. Stepping back
 * goes one level at a time: sectioning -> inspecting -> selected -> overview.
 */
import { LV_SECTION, clampSectionMm } from "./lvSection";

export type ExplorerMode = "overview" | "selected" | "inspecting" | "sectioning";

export interface ExplorerState {
  selectedId: string | null;
  /** The inspected structure; when set it always equals selectedId. */
  inspectedId: string | null;
  /** The section plane, in millimetres from the apex; only ever set while a sectionable structure is inspected. */
  sectionMm: number | null;
}

export type ExplorerAction =
  /** Select a structure (null clears). Selecting anything other than the inspected structure ends the inspection. */
  | { type: "select"; id: string | null }
  /**
   * Inspect a structure (default: the selected one). Ignored unless it can be inspected; `any` (anatomy v3, where
   * every structure has an Inspect view) accepts any structure id.
   */
  | { type: "inspect"; id?: string | null; any?: boolean }
  /** One level back: sectioning -> inspecting; inspecting -> selected (selection kept); selected -> overview. */
  | { type: "back" }
  /** Leave the inspection (and any section) but keep the selection (the "Back to whole heart" action). */
  | { type: "exitInspect" }
  /** Show the section (at the default position) or remove it. Ignored unless a sectionable structure is inspected. */
  | { type: "section"; on: boolean }
  /** Move the section plane (clamped to the allowed range and step). Ignored while no section is shown. */
  | { type: "moveSection"; mm: number }
  /** Put the section plane back at its default position. */
  | { type: "resetSection" };

/** Structures with an Inspect view in this release. */
export const INSPECTABLE_IDS: ReadonlySet<string> = new Set(["left-ventricle"]);

/** Structures with a section view in this release: the left ventricle, whose mesh lvSection.ts was measured on. */
export const SECTIONABLE_IDS: ReadonlySet<string> = new Set([LV_SECTION.structureId]);

export const INITIAL_EXPLORER_STATE: ExplorerState = { selectedId: null, inspectedId: null, sectionMm: null };

export function canInspect(id: string | null | undefined): id is string {
  return typeof id === "string" && INSPECTABLE_IDS.has(id);
}

export function canSection(id: string | null | undefined): id is string {
  return typeof id === "string" && SECTIONABLE_IDS.has(id);
}

export function explorerMode(state: ExplorerState): ExplorerMode {
  if (state.inspectedId) return state.sectionMm !== null ? "sectioning" : "inspecting";
  return state.selectedId ? "selected" : "overview";
}

export function explorerReducer(state: ExplorerState, action: ExplorerAction): ExplorerState {
  switch (action.type) {
    case "select": {
      const id = action.id ?? null;
      if (state.inspectedId && id === state.inspectedId) return state;
      if (id === state.selectedId && !state.inspectedId) return state;
      return { selectedId: id, inspectedId: null, sectionMm: null };
    }
    case "inspect": {
      const id = action.id === undefined ? state.selectedId : action.id;
      if (action.any ? typeof id !== "string" : !canInspect(id)) return state;
      if (state.inspectedId === id) return state;
      return { selectedId: id, inspectedId: id, sectionMm: null };
    }
    case "exitInspect":
      return state.inspectedId ? { selectedId: state.selectedId, inspectedId: null, sectionMm: null } : state;
    case "back":
      if (state.sectionMm !== null) return { ...state, sectionMm: null };
      if (state.inspectedId) return { selectedId: state.selectedId, inspectedId: null, sectionMm: null };
      if (state.selectedId) return { selectedId: null, inspectedId: null, sectionMm: null };
      return state;
    case "section": {
      if (!action.on) return state.sectionMm === null ? state : { ...state, sectionMm: null };
      if (!canSection(state.inspectedId) || state.sectionMm !== null) return state;
      return { ...state, sectionMm: LV_SECTION.defaultMm };
    }
    case "moveSection": {
      if (state.sectionMm === null) return state;
      const mm = clampSectionMm(action.mm);
      return mm === state.sectionMm ? state : { ...state, sectionMm: mm };
    }
    case "resetSection":
      if (state.sectionMm === null || state.sectionMm === LV_SECTION.defaultMm) return state;
      return { ...state, sectionMm: LV_SECTION.defaultMm };
    default:
      return state;
  }
}
