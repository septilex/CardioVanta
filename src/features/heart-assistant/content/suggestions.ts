import { hubInputs } from "../../../content/knowledge/hub";
import type { FieldId, PageKind } from "../bus";
import type { Visit } from "../engine/state";
import { READING_YOUR_RESULT, ROUTES, firstTopic, nextTopic, topicTitle } from "./routes";

export interface Suggestion {
  title: string;
  text: string;
  href: string;
}

/** Where an Assessment input is explained. */
export const inputHref = (id: FieldId) => hubInputs[id].href ?? `/knowledge#input-${id}`;

const ASSESSMENT: Suggestion = { title: "Try the Assessment", text: "Thirteen inputs, one at a time, with sample values to start.", href: "/assessment" };
const EXPLORER: Suggestion = { title: "Explore the heart in 3D", text: "Turn it, open it and tap any part.", href: "/explorer" };
const KNOWLEDGE: Suggestion = { title: "Open the Knowledge Centre", text: "Short explainers for every input and the result.", href: "/knowledge" };
const INPUTS: Suggestion = { title: "Learn what each input means", text: "All thirteen inputs, explained in plain words.", href: "/knowledge#inputs" };
const RESULT: Suggestion = { title: "Reading your result", text: "What the percentage says, and what it doesn't.", href: READING_YOUR_RESULT };

function candidates(visit: Visit): (Suggestion | undefined)[] {
  switch (visit.page) {
    case "assessment":
      return [
        visit.field
          ? { title: `About this input: ${hubInputs[visit.field.id].label}`, text: "What it measures and where the value comes from.", href: inputHref(visit.field.id) }
          : undefined,
        INPUTS,
        RESULT,
        EXPLORER,
      ];
    case "results":
      return [RESULT, INPUTS, EXPLORER];
    case "knowledge-hub":
      return [{ title: firstTopic.title, text: "A good place to start.", href: firstTopic.href }, ASSESSMENT, EXPLORER];
    case "knowledge-topic": {
      const next = nextTopic(visit.slug);
      return [next ? { title: `Next topic: ${next.title}`, text: "Continue in the Knowledge Centre.", href: next.href } : KNOWLEDGE, ASSESSMENT, EXPLORER];
    }
    case "explorer":
      return [KNOWLEDGE, ASSESSMENT, { title: firstTopic.title, text: "See what the heart's signals look like.", href: firstTopic.href }];
    case "case":
      return [RESULT, INPUTS, EXPLORER];
    default:
      return [ASSESSMENT, EXPLORER, KNOWLEDGE];
  }
}

/** Up to three next steps for the page the visitor is on. */
export const suggestionsFor = (visit: Visit, routes: readonly string[] = ROUTES): Suggestion[] =>
  candidates(visit)
    .filter((card): card is Suggestion => !!card && routes.includes(card.href.split("#")[0]))
    .slice(0, 3);

const PLACE: Record<PageKind, string> = {
  home: "You're on the home page",
  assessment: "You're in the Assessment",
  results: "You're at the model's estimate",
  "knowledge-hub": "You're in the Knowledge Centre",
  "knowledge-topic": "You're in the Knowledge Centre",
  explorer: "You're in the Heart Explorer",
  case: "You're in Case Studio",
  chat: "You're in the full chat",
  other: "You're reading about CardioVanta",
};

export function placeOf(visit: Visit): string {
  const title = visit.slug && topicTitle(visit.slug);
  return title ? `You're reading “${title}”` : PLACE[visit.page];
}
