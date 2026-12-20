import type { AssistantEvent, FieldId, PageKind } from "../bus";

/** full: may speak first. quiet: the mascot only. hidden: a small tab at the edge of the screen. */
export type Mode = "full" | "quiet" | "hidden";

export type RuleId =
  | "greeting"
  | "home-start"
  | "field-help"
  | "assessment-pause"
  | "results-reading"
  | "topic-next"
  | "hub-start"
  | "explorer-flow"
  | "explorer-start";

export interface Bubble {
  rule: RuleId;
  text: string;
  /** Goes to `href`, opens the panel, or (with neither) just closes the bubble. */
  action?: { label: string; href?: string; opensPanel?: boolean };
  /** Visible wording of the close button, instead of a cross. */
  close?: string;
}

/** One stay on one page. */
export interface Visit {
  path: string;
  page: PageKind;
  enteredAt: number;
  lastInteractionAt: number;
  lastTypedAt: number | null;
  /** The Assessment input focused last. `helpable` ends when the visitor answers it or leaves it. */
  field: { id: FieldId; at: number; helpable: boolean } | null;
  selection: { id: string; at: number } | null;
  slug: string | null;
  scrolledFar: boolean;
  fired: Partial<Record<RuleId, number>>;
  spokeWhenIdle: boolean;
}

/** One browser session; kept in sessionStorage so a reload does not start it again. */
export interface Session {
  greeted: boolean;
  lastBubbleAt: number | null;
  /** Bubbles shown, not counting the greeting. */
  bubbles: number;
  lastFired: Partial<Record<RuleId, number>>;
  dismissed: RuleId[];
  dismissedInARow: number;
}

export interface AssistantState {
  mode: Mode;
  /** What "Show assistant" returns to. */
  modeBeforeHidden: Exclude<Mode, "hidden">;
  hiddenSince: number | null;
  panelOpen: boolean;
  bubble: Bubble | null;
  visit: Visit;
  session: Session;
}

export type Action =
  | AssistantEvent
  | { type: "tab"; visible: boolean }
  | { type: "scrolled-far" }
  | { type: "bubble-show"; bubble: Bubble; idle: boolean }
  /** dismissed: closed by the visitor. used: its button was pressed. expired: it timed out or gave way to the panel. */
  | { type: "bubble-end"; how: "dismissed" | "used" | "expired" }
  | { type: "panel"; open: boolean }
  | { type: "mode"; mode: Mode };

export const NEW_SESSION: Session = { greeted: false, lastBubbleAt: null, bubbles: 0, lastFired: {}, dismissed: [], dismissedInARow: 0 };

export const newVisit = (path: string, page: PageKind, now: number): Visit => ({
  path,
  page,
  enteredAt: now,
  lastInteractionAt: now,
  lastTypedAt: null,
  field: null,
  selection: null,
  slug: null,
  scrolledFar: false,
  fired: {},
  spokeWhenIdle: false,
});

export const initialState = (now: number, saved: Partial<Pick<AssistantState, "mode" | "modeBeforeHidden" | "session">> = {}): AssistantState => ({
  mode: "full",
  modeBeforeHidden: "full",
  hiddenSince: null,
  panelOpen: false,
  bubble: null,
  visit: newVisit("", "other", now),
  session: NEW_SESSION,
  ...saved,
});

/** Time spent in a hidden tab does not count: every timer of the visit moves on by it. */
function resume(visit: Visit, away: number): Visit {
  return {
    ...visit,
    enteredAt: visit.enteredAt + away,
    lastInteractionAt: visit.lastInteractionAt + away,
    lastTypedAt: visit.lastTypedAt === null ? null : visit.lastTypedAt + away,
    field: visit.field && { ...visit.field, at: visit.field.at + away },
    selection: visit.selection && { ...visit.selection, at: visit.selection.at + away },
  };
}

function withMode(state: AssistantState, mode: Mode): AssistantState {
  const modeBeforeHidden = mode === "hidden" ? (state.mode === "hidden" ? state.modeBeforeHidden : state.mode) : mode;
  return { ...state, mode, modeBeforeHidden, bubble: null, panelOpen: mode === "hidden" ? false : state.panelOpen };
}

export function reduce(state: AssistantState, action: Action, now: number): AssistantState {
  const { visit, session } = state;
  switch (action.type) {
    case "route":
      if (action.path === visit.path && action.page === visit.page) return state;
      return { ...state, visit: newVisit(action.path, action.page, now), bubble: null, panelOpen: false };
    case "interaction":
      return {
        ...state,
        visit: {
          ...visit,
          lastInteractionAt: now,
          lastTypedAt: action.typing ? now : visit.lastTypedAt,
          field: visit.field && action.typing ? { ...visit.field, helpable: false } : visit.field,
        },
      };
    case "explorer-select":
      return { ...state, visit: { ...visit, selection: action.structureId ? { id: action.structureId, at: now } : null } };
    case "assessment-field-focus":
      if (action.fieldId === null) return { ...state, visit: { ...visit, field: visit.field && { ...visit.field, helpable: false } } };
      // Moving between the options of one question is not a new focus.
      if (visit.field?.helpable && visit.field.id === action.fieldId) return state;
      return { ...state, visit: { ...visit, field: { id: action.fieldId, at: now, helpable: true } } };
    case "knowledge-topic-view":
      return { ...state, visit: { ...visit, slug: action.slug } };
    case "scrolled-far":
      return { ...state, visit: { ...visit, scrolledFar: true } };
    case "tab":
      if (!action.visible) return state.hiddenSince === null ? { ...state, hiddenSince: now } : state;
      if (state.hiddenSince === null) return state;
      return { ...state, hiddenSince: null, visit: resume(visit, now - state.hiddenSince) };
    case "bubble-show": {
      const { rule } = action.bubble;
      return {
        ...state,
        bubble: action.bubble,
        visit: { ...visit, fired: { ...visit.fired, [rule]: (visit.fired[rule] ?? 0) + 1 }, spokeWhenIdle: visit.spokeWhenIdle || action.idle },
        session: {
          ...session,
          greeted: session.greeted || rule === "greeting",
          lastBubbleAt: now,
          bubbles: session.bubbles + (rule === "greeting" ? 0 : 1),
          lastFired: { ...session.lastFired, [rule]: now },
        },
      };
    }
    case "bubble-end": {
      if (!state.bubble) return state;
      if (action.how === "expired") return { ...state, bubble: null };
      if (action.how === "used") return { ...state, bubble: null, session: { ...session, dismissedInARow: 0 } };
      const dismissedInARow = session.dismissedInARow + 1;
      const next = { ...state, bubble: null, session: { ...session, dismissedInARow, dismissed: [...session.dismissed, state.bubble.rule] } };
      return dismissedInARow >= 2 ? withMode(next, "quiet") : next;
    }
    case "panel":
      // Someone who opened the panel has found the assistant: no introduction needed any more.
      return { ...state, panelOpen: action.open, bubble: null, session: action.open ? { ...session, greeted: true } : session };
    case "mode":
      return { ...withMode(state, action.mode), session: action.mode === "full" ? { ...session, dismissedInARow: 0 } : session };
  }
}
