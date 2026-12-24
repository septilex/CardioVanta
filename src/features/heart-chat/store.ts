/** The conversation. It lives in memory only: closing or reloading the page forgets it. */
import PASSAGES from "../../content/assistant-passages.json";
import { STRUCTURES } from "../../app/explorer/unified/content";
import type { Passage } from "./engine/passages";
import { makeSearch } from "./engine/search";
import { understand } from "./engine/understand";
import { run } from "./run";

export interface Message {
  from: "visitor" | "assistant";
  text: string;
  sources?: Passage["sources"];
  href?: { to: string; label: string };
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
const NOTHING = "I don't have a source for that, so I won't guess. I can explain the heart, the 13 measurements, the two estimates and the ECG model.";

async function answer(question: string): Promise<Omit<Message, "from">> {
  const understood = understand(question, STRUCTURES);
  if (understood.kind === "emergency") return { text: EMERGENCY, urgent: true };
  if (understood.kind === "personal") return { text: PERSONAL };
  if (understood.kind === "action") return run(understood.command, STRUCTURES).then(({ text, href }) => ({ text, href }));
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
