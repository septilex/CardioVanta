import { RULES, type Rule } from "./rules";
import type { AssistantState, Bubble } from "./state";

const SECOND = 1000;
export const IDLE_MS = 75 * SECOND;
export const TYPING_MS = 30 * SECOND;
export const GAP_MS = 90 * SECOND;
export const REPEAT_MS = 10 * 60 * SECOND;
export const MAX_BUBBLES = 3;

/**
 * The next best thing to say, or nothing. Pure: the same state and time always give the same answer. A rule speaks
 * only in full mode, in a visible tab, with no bubble or panel open, and within the limits above.
 */
export function nextBubble(state: AssistantState, now: number, rules: readonly Rule[] = RULES): { bubble: Bubble; idle: boolean } | null {
  const { visit, session } = state;
  if (state.mode !== "full" || state.hiddenSince !== null || state.bubble || state.panelOpen) return null;
  if (session.lastBubbleAt !== null && now - session.lastBubbleAt < GAP_MS) return null;

  const paused = now - visit.lastInteractionAt >= IDLE_MS && (visit.lastTypedAt === null || now - visit.lastTypedAt >= TYPING_MS);
  for (const rule of rules) {
    const greeting = rule.id === "greeting";
    if (greeting ? session.greeted : session.bubbles >= MAX_BUBBLES) continue;
    if (rule.page && rule.page !== visit.page) continue;
    if (rule.idle && (!paused || visit.spokeWhenIdle)) continue;
    if ((visit.fired[rule.id] ?? 0) >= rule.perVisit || session.dismissed.includes(rule.id)) continue;
    const last = session.lastFired[rule.id];
    if (last !== undefined && now - last < REPEAT_MS) continue;
    if (!rule.ready(visit, now)) continue;
    const said = rule.say(visit);
    if (said) return { bubble: { rule: rule.id, ...said }, idle: !!rule.idle };
  }
  return null;
}
