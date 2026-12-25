import { hubCards } from "../../../content/knowledge/hub";

/**
 * The only pages the assistant may send anyone to. `scripts/check-assistant-content.ts` checks each against the real
 * pages; a rule that needs a page missing from this list is never played (see `playable`).
 */
export const ROUTES: readonly string[] = ["/case", "/chat", "/assessment", "/explorer", "/knowledge", ...hubCards.map((card) => `/knowledge/${card.slug}`)];

export const READING_YOUR_RESULT = "/knowledge/reading-your-result";

const topic = (slug: string) => hubCards.find((card) => card.slug === slug);
export const topicTitle = (slug: string) => topic(slug)?.title;

/** The topic after this one, in the order the Knowledge Centre lists them; none after the last. */
export function nextTopic(slug: string | null) {
  const at = hubCards.findIndex((card) => card.slug === slug);
  const next = at < 0 ? undefined : hubCards[at + 1];
  return next && { title: next.title, href: `/knowledge/${next.slug}` };
}

export const firstTopic = { title: hubCards[0].title, href: `/knowledge/${hubCards[0].slug}` };
