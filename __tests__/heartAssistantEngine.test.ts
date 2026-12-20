import { GAP_MS, IDLE_MS, MAX_BUBBLES, REPEAT_MS, nextBubble } from "../src/features/heart-assistant/engine/next";
import { RULES, playable } from "../src/features/heart-assistant/engine/rules";
import { initialState, reduce, type Action, type AssistantState } from "../src/features/heart-assistant/engine/state";

const T0 = 1_000_000;
const S = 1000;
const FAR_LATER = 60 * 60 * S;

/** A visitor who has already been greeted, on the given page since T0. */
function on(path: string, page: AssistantState["visit"]["page"], now = T0): AssistantState {
  const start = initialState(now);
  return reduce({ ...start, session: { ...start.session, greeted: true } }, { type: "route", path, page }, now);
}
const after = (state: AssistantState, ...steps: [Action, number][]) => steps.reduce((s, [action, at]) => reduce(s, action, at), state);
const ruleAt = (state: AssistantState, now: number) => nextBubble(state, now)?.bubble.rule;

/** Shows what the engine wants to say, then ends it as the visitor would. */
function speak(state: AssistantState, now: number, how: "dismissed" | "used" | "expired") {
  const next = nextBubble(state, now);
  if (!next) throw new Error("expected a bubble");
  return after(state, [{ type: "bubble-show", ...next }, now], [{ type: "bubble-end", how }, now + S]);
}

describe("Heart Assistant engine", () => {
  it("greets two seconds after the first page of a session, once", () => {
    const state = reduce(initialState(T0), { type: "route", path: "/", page: "home" }, T0);
    expect(ruleAt(state, T0 + 1 * S)).toBeUndefined();
    expect(ruleAt(state, T0 + 2 * S)).toBe("greeting");
    expect(ruleAt(speak(state, T0 + 2 * S, "used"), T0 + 10 * S)).toBeUndefined();
  });

  it("waits for 75 quiet seconds, and any interaction starts them again", () => {
    const state = on("/", "home");
    expect(ruleAt(state, T0 + IDLE_MS - 1)).toBeUndefined();
    expect(ruleAt(state, T0 + IDLE_MS)).toBe("home-start");
    const moved = after(state, [{ type: "interaction", typing: false }, T0 + 60 * S]);
    expect(ruleAt(moved, T0 + IDLE_MS)).toBeUndefined();
    expect(ruleAt(moved, T0 + 60 * S + IDLE_MS)).toBe("home-start");
  });

  it("does not count time in a hidden tab, and never speaks there", () => {
    const away = after(on("/", "home"), [{ type: "tab", visible: false }, T0 + 10 * S]);
    expect(ruleAt(away, T0 + FAR_LATER)).toBeUndefined();
    const back = after(away, [{ type: "tab", visible: true }, T0 + FAR_LATER]);
    expect(ruleAt(back, T0 + FAR_LATER + 64 * S)).toBeUndefined();
    expect(ruleAt(back, T0 + FAR_LATER + 65 * S)).toBe("home-start");
  });

  it("leaves 90 seconds between two bubbles", () => {
    const shown = speak(on("/", "home"), T0 + IDLE_MS, "expired");
    const results = after(shown, [{ type: "route", path: "/assessment", page: "results" }, T0 + IDLE_MS + 5 * S]);
    expect(ruleAt(results, T0 + IDLE_MS + GAP_MS - 1)).toBeUndefined();
    expect(ruleAt(results, T0 + IDLE_MS + GAP_MS)).toBe("results-reading");
  });

  it("does not repeat a rule within ten minutes", () => {
    const said = T0 + IDLE_MS;
    const again = after(speak(on("/", "home"), said, "expired"), [{ type: "route", path: "/about", page: "other" }, said + 2 * S], [{ type: "route", path: "/", page: "home" }, said + 3 * S]);
    expect(ruleAt(again, said + REPEAT_MS - 1)).toBeUndefined();
    expect(ruleAt(again, said + REPEAT_MS)).toBe("home-start");
  });

  it("stops after three bubbles in a session", () => {
    const state = on("/", "home");
    const full = { ...state, session: { ...state.session, bubbles: MAX_BUBBLES } };
    expect(ruleAt(full, T0 + FAR_LATER)).toBeUndefined();
    expect(ruleAt({ ...full, session: { ...full.session, bubbles: MAX_BUBBLES - 1 } }, T0 + FAR_LATER)).toBe("home-start");
  });

  it("turns quiet after two dismissals in a row, but not when one was used in between", () => {
    const results: [Action, number] = [{ type: "route", path: "/assessment", page: "results" }, T0 + 200 * S];
    const once = after(speak(on("/", "home"), T0 + IDLE_MS, "dismissed"), results);
    expect(once.mode).toBe("full");
    const twice = speak(once, T0 + 203 * S, "dismissed");
    expect(twice.mode).toBe("quiet");
    expect(ruleAt(twice, T0 + FAR_LATER)).toBeUndefined();
    expect(speak(after(speak(on("/", "home"), T0 + IDLE_MS, "used"), results), T0 + 203 * S, "dismissed").mode).toBe("full");
  });

  it("offers help with an input after eight seconds, unless it is being answered or was left", () => {
    const focused = after(on("/assessment", "assessment"), [{ type: "assessment-field-focus", fieldId: "chol" }, T0 + 5 * S]);
    expect(ruleAt(focused, T0 + 12 * S)).toBeUndefined();
    expect(nextBubble(focused, T0 + 13 * S)?.bubble.action?.href).toBe("/knowledge#input-chol");
    expect(ruleAt(after(focused, [{ type: "interaction", typing: true }, T0 + 7 * S]), T0 + 13 * S)).toBeUndefined();
    expect(ruleAt(after(focused, [{ type: "assessment-field-focus", fieldId: null }, T0 + 7 * S]), T0 + 13 * S)).toBeUndefined();
  });

  it("gives a flow tip 20 seconds after a selection that nothing followed", () => {
    const selected = after(on("/explorer", "explorer"), [{ type: "explorer-select", structureId: "right-ventricle" }, T0 + 5 * S]);
    expect(nextBubble(selected, T0 + 25 * S)?.bubble.text).toBe("From the right ventricle, blood goes next to the pulmonary trunk.");
    expect(ruleAt(after(selected, [{ type: "interaction", typing: false }, T0 + 9 * S]), T0 + 25 * S)).toBeUndefined();
  });

  it("never plays a rule whose page does not exist", () => {
    const without = playable(RULES, ["/explorer", "/knowledge"]);
    expect(without.map((rule) => rule.id)).not.toContain("home-start");
    expect(nextBubble(on("/", "home"), T0 + FAR_LATER, without)).toBeNull();
  });
});
