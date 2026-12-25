import type { hubInputs } from "../../content/knowledge/hub";

export type PageKind = "home" | "assessment" | "results" | "knowledge-hub" | "knowledge-topic" | "explorer" | "case" | "chat" | "other";
export type FieldId = keyof typeof hubInputs;

/** Everything the assistant is ever told: where the visitor is and that something happened, never what was typed. */
export type AssistantEvent =
  | { type: "route"; path: string; page: PageKind }
  /** Throttled to one per second. `typing` says that it happened in a form field. */
  | { type: "interaction"; typing: boolean }
  | { type: "explorer-select"; structureId: string | null }
  | { type: "assessment-field-focus"; fieldId: FieldId | null }
  | { type: "knowledge-topic-view"; slug: string };

const listeners = new Set<(event: AssistantEvent) => void>();

export const assistant = {
  emit(event: AssistantEvent) {
    listeners.forEach((listener) => listener(event));
  },
  subscribe(listener: (event: AssistantEvent) => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
