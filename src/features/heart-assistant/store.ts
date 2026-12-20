import { useSyncExternalStore } from "react";
import { NEW_SESSION, initialState, reduce, type Action, type AssistantState, type Mode, type Session } from "./engine/state";

const MODE_KEY = "cv-heart-assistant";
const SESSION_KEY = "cv-heart-assistant-session";

const isMode = (value: unknown): value is Mode => value === "full" || value === "quiet" || value === "hidden";

/** Storage can be blocked, full or hold anything: the assistant then simply starts fresh. */
function read(storage: () => Storage, key: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(storage().getItem(key) ?? "null");
    return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
function write(storage: () => Storage, key: string, value: unknown) {
  try {
    storage().setItem(key, JSON.stringify(value));
  } catch {}
}

function load(): AssistantState {
  if (typeof window === "undefined") return initialState(0);
  const { mode, modeBeforeHidden } = read(() => localStorage, MODE_KEY);
  return initialState(Date.now(), {
    mode: isMode(mode) ? mode : "full",
    modeBeforeHidden: modeBeforeHidden === "quiet" ? "quiet" : "full",
    session: { ...NEW_SESSION, ...(read(() => sessionStorage, SESSION_KEY) as Partial<Session>) },
  });
}

let state = load();
const listeners = new Set<() => void>();

export const getSnapshot = () => state;

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function dispatch(action: Action) {
  const before = state;
  state = reduce(before, action, Date.now());
  if (state === before) return;
  if (state.mode !== before.mode) write(() => localStorage, MODE_KEY, { mode: state.mode, modeBeforeHidden: state.modeBeforeHidden });
  if (state.session !== before.session) write(() => sessionStorage, SESSION_KEY, state.session);
  listeners.forEach((listener) => listener());
}

/** Subscribes to one part of the state. `select` must return a stored value, not build a new object. */
export function useAssistant<T>(select: (state: AssistantState) => T): T {
  const value = () => select(state);
  return useSyncExternalStore(subscribe, value, value);
}
