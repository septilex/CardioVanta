import type { PageKind } from "../bus";
import { flowTip } from "../content/explorerTip";
import { READING_YOUR_RESULT, ROUTES, firstTopic, nextTopic } from "../content/routes";
import { inputHref } from "../content/suggestions";
import type { Bubble, RuleId, Visit } from "./state";

const SECOND = 1000;

export interface Rule {
  id: RuleId;
  /** Absent: any page. */
  page?: PageKind;
  /** Waits for the visitor to pause; at most one such bubble per page visit. */
  idle?: boolean;
  perVisit: number;
  /** Pages the rule sends people to. Without them it is never played. */
  needs: readonly string[];
  ready(visit: Visit, now: number): boolean;
  say(visit: Visit): Omit<Bubble, "rule"> | null;
}

const ALL_RULES: readonly Rule[] = [
  {
    id: "greeting",
    perVisit: 1,
    needs: ["/assessment", "/explorer", "/knowledge"],
    ready: (visit, now) => now - visit.enteredAt >= 2 * SECOND,
    say: () => ({ text: "Hi, I'm your Heart Assistant. Want a quick look around?", action: { label: "Show me", opensPanel: true }, close: "Not now" }),
  },
  {
    id: "home-start",
    page: "home",
    idle: true,
    perVisit: 1,
    needs: ["/assessment"],
    ready: () => true,
    say: () => ({ text: "Not sure where to start? The Assessment is a good first step.", action: { label: "Open the Assessment", href: "/assessment" } }),
  },
  {
    id: "field-help",
    page: "assessment",
    perVisit: 2,
    needs: ["/knowledge"],
    ready: ({ field }, now) => !!field?.helpable && now - field.at >= 8 * SECOND,
    say: ({ field }) => field && { text: "Not sure what this input means? I can explain it.", action: { label: "Explain it", href: inputHref(field.id) } },
  },
  {
    id: "assessment-pause",
    page: "assessment",
    idle: true,
    perVisit: 1,
    needs: [],
    ready: () => true,
    say: () => ({ text: "Take your time. Tap me if an input is unclear.", action: { label: "Show help", opensPanel: true } }),
  },
  {
    id: "results-reading",
    page: "results",
    perVisit: 1,
    needs: [READING_YOUR_RESULT],
    ready: (visit, now) => now - visit.enteredAt >= 3 * SECOND,
    say: () => ({ text: "Want to know how to read this estimate? It isn't a diagnosis.", action: { label: "Read how", href: READING_YOUR_RESULT } }),
  },
  {
    id: "topic-next",
    page: "knowledge-topic",
    perVisit: 1,
    needs: ["/knowledge"],
    ready: (visit, now) => visit.scrolledFar && now - visit.enteredAt >= 45 * SECOND,
    say: ({ slug }) => {
      const next = nextTopic(slug);
      return next ? { text: "Nice. Ready for the next topic?", action: { label: next.title, href: next.href } } : null;
    },
  },
  {
    id: "hub-start",
    page: "knowledge-hub",
    idle: true,
    perVisit: 1,
    needs: [firstTopic.href],
    ready: () => true,
    say: () => ({ text: `A good place to start: ${firstTopic.title}.`, action: { label: "Open the topic", href: firstTopic.href } }),
  },
  {
    id: "explorer-flow",
    page: "explorer",
    perVisit: 1,
    needs: [],
    // The press that selected the structure may be reported a moment after the selection itself.
    ready: ({ selection, lastInteractionAt }, now) => !!selection && now - selection.at >= 20 * SECOND && lastInteractionAt - selection.at < SECOND,
    say: ({ selection }) => {
      const text = selection && flowTip(selection.id);
      return text ? { text, action: { label: "Got it" } } : null;
    },
  },
  {
    id: "explorer-start",
    page: "explorer",
    idle: true,
    perVisit: 1,
    needs: [],
    ready: ({ selection }) => !selection,
    say: () => ({ text: "Tap any part of the heart to learn what it does." }),
  },
];

/** The rules whose destinations all exist. */
export const playable = (rules: readonly Rule[], routes: readonly string[]) => rules.filter((rule) => rule.needs.every((path) => routes.includes(path)));

export const RULES = playable(ALL_RULES, ROUTES);
export const DROPPED = ALL_RULES.filter((rule) => !RULES.includes(rule)).map((rule) => rule.id);
