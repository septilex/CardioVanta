/**
 * The Heart Explorer's view state: one small reducer that React owns. The panel, the structure list, the 3D view and
 * the live announcements all read from it; the engine only mirrors it (HeartViewer.select / inspect).
 *
 * - overview: nothing selected; the whole heart.
 * - selected: one structure selected; the whole heart, with that structure outlined and the rest dimmed.
 * - inspecting: one structure examined in place; every other structure faded to a ghost, the camera framed on it.
 *
 * Inspecting always keeps the structure selected, so stepping back (Escape or Back) returns to the whole heart with the
 * same selection. Only structures listed in INSPECTABLE_IDS can be inspected; B4 covers the left ventricle only, the
 * structure whose geometry the Phase 0 audit checked (one closed, consistently wound surface with a real cavity).
 */

export type ExplorerMode = "overview" | "selected" | "inspecting";

export interface ExplorerState {
  selectedId: string | null;
  /** The inspected structure; when set it always equals selectedId. */
  inspectedId: string | null;
}

export type ExplorerAction =
  /** Select a structure (null clears). Selecting anything other than the inspected structure ends the inspection. */
  | { type: "select"; id: string | null }
  /** Inspect a structure (default: the selected one). Ignored unless it can be inspected. */
  | { type: "inspect"; id?: string | null }
  /** One level back: inspecting -> selected (selection kept); selected -> overview. */
  | { type: "back" }
  /** Leave the inspection but keep the selection (the "Back to whole heart" action). */
  | { type: "exitInspect" };

/** Structures with an Inspect view in this release. */
export const INSPECTABLE_IDS: ReadonlySet<string> = new Set(["left-ventricle"]);

export const INITIAL_EXPLORER_STATE: ExplorerState = { selectedId: null, inspectedId: null };

export function canInspect(id: string | null | undefined): id is string {
  return typeof id === "string" && INSPECTABLE_IDS.has(id);
}

export function explorerMode(state: ExplorerState): ExplorerMode {
  if (state.inspectedId) return "inspecting";
  return state.selectedId ? "selected" : "overview";
}

export function explorerReducer(state: ExplorerState, action: ExplorerAction): ExplorerState {
  switch (action.type) {
    case "select": {
      const id = action.id ?? null;
      if (state.inspectedId && id === state.inspectedId) return state;
      if (id === state.selectedId && !state.inspectedId) return state;
      return { selectedId: id, inspectedId: null };
    }
    case "inspect": {
      const id = action.id === undefined ? state.selectedId : action.id;
      if (!canInspect(id)) return state;
      if (state.inspectedId === id) return state;
      return { selectedId: id, inspectedId: id };
    }
    case "exitInspect":
      return state.inspectedId ? { selectedId: state.selectedId, inspectedId: null } : state;
    case "back":
      if (state.inspectedId) return { selectedId: state.selectedId, inspectedId: null };
      if (state.selectedId) return { selectedId: null, inspectedId: null };
      return state;
    default:
      return state;
  }
}
