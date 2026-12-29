/** The conversation. It lives in memory only: closing or reloading the page forgets it. */
import LINES from "../../content/assistant-lines.json";
import PASSAGES from "../../content/assistant-passages.json";
import { STRUCTURES } from "../../app/explorer/unified/content";
import { askFacts } from "../../lib/heartFacts";
import { askLibrary, type Found } from "../../lib/library";
import { heartStage } from "../../lib/heartStage";
import { lessonFor, lessonOf, partAsked, partExplained, seen, stepsOf, taught, type Step } from "./engine/explain";
import type { Passage } from "./engine/passages";
import { makeSearch } from "./engine/search";
import { personalFollowUp, understand } from "./engine/understand";
import { run } from "./run";

/** A passage quoted from the library. */
export interface Quote {
  origin: string;
  text: string;
  sources: Passage["sources"];
  href?: { to: string; label: string };
}
export interface Message {
  from: "visitor" | "assistant";
  text: string;
  /** The same text in steps, each with what the 3D heart shows meanwhile. */
  steps?: Step[];
  /** The lesson (content/lessons.json) it is. */
  lesson?: string;
  /** Put together from the fact map (content/facts.json). */
  facts?: true;
  /** Said once beside the answer. */
  note?: string;
  /** What the text is from, when it is quoted from the full library. */
  origin?: string;
  /** The small model on this computer wrote the text from the passages in `more`. */
  written?: boolean;
  /** The question as the library understood it. Set only on its answers: this is all the chat remembers for "tell me more". */
  asked?: string;
  sources?: Passage["sources"];
  href?: { to: string; label: string };
  /** Other passages that match, best first. */
  more?: Quote[];
  urgent?: boolean;
  /** How the character says it, when it is not simply an answer. */
  mood?: "hello" | "thanks" | "unsure" | "done";
}

export const LONGEST = 300;
const search = makeSearch(PASSAGES);
let state: { messages: readonly Message[]; busy: boolean } = { messages: [], busy: false };
const listeners = new Set<() => void>();
const set = (next: Partial<typeof state>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};
export const getChat = () => state;
export function subscribeChat(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}


function quote(f: Found): Quote {
  const ours = !/^https?:/.test(f.link);
  const name = [f.title, f.heading].filter(Boolean).join(": ");
  const origin = f.level === 2 ? `Research paper (${f.kind}), written for doctors` : ours && !name.includes("CardioVanta") ? `CardioVanta: ${name}` : name;
  const about = [f.level === 2 && f.published.slice(0, 4), f.level === 2 && f.licence].filter(Boolean).join(", ");
  const maker = f.link.startsWith("https://medlineplus.gov/") ? "MedlinePlus: " : "";
  return {
    origin,
    text: f.text,
    sources: ours ? f.cites : f.cites.length ? f.cites : [{ title: `${maker}${f.title}${about ? ` (${about})` : ""}`, url: f.link }],
    href: ours && f.link ? { to: f.link, label: "Read more" } : undefined,
  };
}

/** "Maya, what is angina?" asks what angina is. */
const unnamed = (question: string) => (/\b(who|what)( is|'s|s| are)( you)?,? maya\b/i.test(question) ? "who are you" : question.replace(/[,\s]*\bmaya\b[,:!]?\s*/gi, " ").trim() || "hello");

/** Small talk with nothing else in it. */
function smallTalk(question: string): string | null {
  const q = question.toLowerCase().replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
  if (/^((hi|hello|hey|good (morning|afternoon|evening))( there)?)?\s?(who are you|what are you|what can you do|whats your name)?$/.test(q) && q) return HELLO;
  // Only the chat page has that background, and "the background of heart disease" is a real question.
  if (heartStage.current?.opens && /^(what|why|explain|tell|whats)\b/.test(q) && /(\b(that|this|the|your) (moving )?(background|backdrop)( for| here)?|\bin the background|\bbehind you)$/.test(q)) return BACKDROP;
  return /^(ok |okay |great |cool )?(thanks|thank you|thankyou|thx)( so much| a lot| very much)?$/.test(q) ? THANKS : null;
}

/** What he always says in the same words. Recorded with the lessons (scripts/library/speak.py). */
const { emergency: EMERGENCY, personal: PERSONAL, hello: HELLO, thanks: THANKS, backdrop: BACKDROP, general: GENERAL, unsure: UNSURE, nomore: NO_MORE, nothing: NOTHING } = LINES;
const FIXED = new Set(Object.values(LINES));
/** There is a recording of him saying it. */
export const isRecorded = (m: Pick<Message, "text" | "lesson">) => !!m.lesson || FIXED.has(m.text);

/** "How can I lower my cholesterol?" asks what is good for anyone. A question about a medicine, or about one's own illness, does not. */
const HOW_TO = /^(please |can you |could you )*(tell me |explain (to me )?)?(how|what)\b.*\b(prevent|lower|reduce|keep|check|measure|quit|stop smoking|improve|protect|eat|exercise|works?)\b/;
const OWN = /\b(dose|mg|take|taking|skip|my (heart attack|condition|disease|surgery|stent|pacemaker|pain|ecg|results?|medicines?|medication|tablets?|pills?|doctor))\b/;
/** "Can I drink coffee?" asks what is safe for one person, which no page can know. */
const MAY_I = /\b(can|may|should|could|must) i (still |safely |ever )?(drink|eat|have|take|smoke|exercise|run|swim|lift|drive|fly|travel|work|go|stop|start|skip|get)\b/;
/** From the fact map (content/facts.json), which our server reads. Safety replies and taught questions never get this far. */
async function factsFor(question: string) {
  const found = taught(question) ? null : await askFacts(question);
  return found && { ...found, text: found.steps.map((s) => s.text).join(" "), facts: true as const };
}
const general = async (question: string) => {
  const q = question.toLowerCase();
  return HOW_TO.test(q) && !OWN.test(q) ? (lessonFor(question) ?? (await factsFor(question))) : null;
};

async function answer(asIs: string): Promise<Omit<Message, "from">> {
  const question = unnamed(asIs);
  const understood = understand(question, STRUCTURES);
  if (understood.kind === "emergency") return { text: EMERGENCY, urgent: true };
  if (understood.kind === "personal" || (understood.kind === "question" && MAY_I.test(question.toLowerCase()) && !/^\W*how\b/i.test(question))) {
    const lesson = await general(question);
    return lesson ? { ...lesson, asked: undefined, note: GENERAL } : { text: PERSONAL, mood: "unsure" };
  }
  if (understood.kind === "action") {
    const { command } = understood;
    const { text, href } = await run(command, STRUCTURES);
    // On the chat page the heart is his to explain; beside another page's heart the panel only says what it did.
    const told = !heartStage.current?.opens ? null : command.do === "part" ? partExplained(command.id) : command.do === "flow" && command.on ? lessonOf("blood-flow") : null;
    return told ? { ...told, asked: undefined } : { text, href, mood: "done" };
  }
  const chat = smallTalk(question);
  if (chat) return { text: chat, mood: chat === THANKS ? "thanks" : chat === HELLO ? "hello" : undefined };
  const part = partAsked(question);
  const known = part && partExplained(part);
  if (known) return known;
  // Only the library's own answers are remembered: not an emergency, a personal question or an action.
  const last = state.messages.findLast((m) => m.asked);
  if (last && personalFollowUp(question)) return { text: PERSONAL, mood: "unsure" };
  const facts = await factsFor(question);
  if (facts) return facts;
  const library = await askLibrary(question, last && { question: last.asked!, answer: last.text.slice(0, 600), lesson: last.lesson });
  if (library) {
    const lesson = library.lesson && lessonOf(library.lesson);
    if (lesson) return { ...lesson, asked: library.asked };
    const quotes = library.found.map(quote);
    if (!quotes.length) return { text: NOTHING, mood: "unsure" };
    const { written, asked } = library;
    const about = asked ?? question;
    if (written && "unknown" in written) return { text: last && /^(please )?(tell me more|more|go on|continue)\b/i.test(question) ? NO_MORE : UNSURE, more: quotes, mood: "unsure" };
    const from = written?.from.map((i) => quotes[i]).filter(Boolean) ?? [];
    if (written && from.length) {
      const sources = [...new Map(from.flatMap((q) => q.sources).map((s) => [s.url, s])).values()];
      const steps = seen(written.steps ?? [], about);
      // Too few steps passed the check: the source's own words follow.
      if (steps.length && steps.length < 3) steps.push(...stepsOf(from[0].text, about).slice(0, 2).map((s, i) => ({ ...s, head: i ? "It goes on" : "In the source's words" })));
      return { text: written.text, steps, asked, written: true, sources, href: from[0].href, more: quotes };
    }
    const [first, ...more] = quotes;
    return { ...first, steps: stepsOf(first.text, about), asked, more };
  }
  const lesson = lessonFor(question);
  if (lesson) return { ...lesson, asked: undefined };
  const best = search(question)[0]?.passage;
  if (!best) return { text: NOTHING, mood: "unsure" };
  return { text: best.text, steps: stepsOf(best.text, question), sources: best.sources, href: best.href ? { to: best.href, label: "Read more" } : undefined };
}

export async function ask(text: string) {
  const question = text.trim().slice(0, LONGEST);
  if (!question || state.busy) return;
  set({ busy: true, messages: [...state.messages, { from: "visitor", text: question }] });
  let reply: Omit<Message, "from">;
  try {
    reply = await answer(question);
  } catch {
    reply = { text: "Something went wrong and I couldn't do that. Please try again." };
  }
  set({ busy: false, messages: [...state.messages, { from: "assistant", ...reply }] });
}
export const forget = () => set({ messages: [], busy: false });
