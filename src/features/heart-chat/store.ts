/** The conversation. It lives in memory only: closing or reloading the page forgets it. */
import PASSAGES from "../../content/assistant-passages.json";
import { STRUCTURES } from "../../app/explorer/unified/content";
import { askLibrary, type Found } from "../../lib/library";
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

const EMERGENCY = "If this is happening now, call your local emergency number straight away. Chest pain, trouble breathing or collapse can be an emergency. I can't help with one, so please don't wait for an answer here.";
const PERSONAL = "I can't answer that about you. I'm a study guide, and I can't diagnose or advise on treatment. A doctor who knows you can. I can explain what a test or a measurement is.";
const HELLO = "Hi! I'm CardioVanta's heart assistant. Ask me how the heart works, what a heart test shows, or how this website works. I can't diagnose you, but I can explain things simply.";
const THANKS = "You're welcome! Ask me anything else about the heart.";
const UNSURE = "I don't have a source that answers that, so I won't guess. The closest pages I found are below.";
const NOTHING = "I don't have a source for that, so I won't guess. I can explain the heart, the 13 measurements, the two estimates and the ECG model.";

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

/** Small talk with nothing else in it. */
function smallTalk(question: string): string | null {
  const q = question.toLowerCase().replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
  if (/^((hi|hello|hey|good (morning|afternoon|evening))( there)?)?\s?(who are you|what are you|what can you do|whats your name)?$/.test(q) && q) return HELLO;
  return /^(ok |okay |great |cool )?(thanks|thank you|thankyou|thx)( so much| a lot| very much)?$/.test(q) ? THANKS : null;
}

async function answer(question: string): Promise<Omit<Message, "from">> {
  const understood = understand(question, STRUCTURES);
  if (understood.kind === "emergency") return { text: EMERGENCY, urgent: true };
  if (understood.kind === "personal") return { text: PERSONAL };
  if (understood.kind === "action") return run(understood.command, STRUCTURES).then(({ text, href }) => ({ text, href }));
  const chat = smallTalk(question);
  if (chat) return { text: chat };
  // Only the library's own answers are remembered: not an emergency, a personal question or an action.
  const last = state.messages.findLast((m) => m.asked);
  if (last && personalFollowUp(question)) return { text: PERSONAL };
  const library = await askLibrary(question, last && { question: last.asked!, answer: last.text.slice(0, 600) });
  if (library) {
    const quotes = library.found.map(quote);
    if (!quotes.length) return { text: NOTHING };
    const { written, asked } = library;
    if (written && "unknown" in written) return { text: UNSURE, more: quotes };
    const from = written?.from.map((i) => quotes[i]).filter(Boolean) ?? [];
    if (written && from.length) {
      const sources = [...new Map(from.flatMap((q) => q.sources).map((s) => [s.url, s])).values()];
      return { text: written.text, asked, written: true, sources, href: from[0].href, more: quotes };
    }
    const [first, ...more] = quotes;
    return { ...first, asked, more };
  }
  const best = search(question)[0]?.passage;
  if (!best) return { text: NOTHING };
  return { text: best.text, sources: best.sources, href: best.href ? { to: best.href, label: "Read more" } : undefined };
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
