/**
 * The full heart library, when this site runs on a computer that has it (scripts/library/serve.py). next.config.ts
 * switches it on; on the public site it is off, no request is made and the browser searches the site's own passages.
 */
export interface Found {
  /** 1: written in plain English. 2: a research paper, written for doctors. */
  level: 1 | 2;
  kind: string;
  title: string;
  published: string;
  licence: string;
  link: string;
  heading: string;
  text: string;
  cites: { title: string; url: string }[];
}
/** A short answer written from the passages by the small model on the same computer, already checked against them. */
export type Written = { text: string; steps?: { head: string; text: string }[]; from: number[] } | { unknown: true };
export interface LibraryStatus {
  sources: number;
  passages: number;
  papers: number;
  /** The small model is loaded, so answers are written and not only quoted. */
  writes: boolean;
  /** The character can be heard, and can hear a spoken question. */
  speaks: boolean;
  hears: boolean;
}

const ON = process.env.LIBRARY_ON === "1";
const WAIT_MS = 30_000; // the library gives up on the model after 20 seconds and sends the passages alone

async function request<T>(path: string, init?: RequestInit): Promise<T | null> {
  if (!ON) return null;
  try {
    const response = await fetch(`/library-api/${path}`, { ...init, signal: AbortSignal.timeout(WAIT_MS) });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Null when the library is not running here. */
export const libraryStatus = () => request<LibraryStatus>("status");
/** The last question the library answered, and its answer: what "tell me more" refers to. */
export interface Before {
  question: string;
  answer: string;
  lesson?: string;
}
/** The conversation so far, so that everyday talk can follow on. */
export interface Talk {
  chatting: boolean;
  said: { from: "visitor" | "assistant"; text: string }[];
}
/** The name of the lesson that answers it (content/lessons.json), or else the passages that match, best first, and an answer written from them if one passed its check; null when the library is not running here. */
export const askLibrary = (question: string, before?: Before, talk?: Talk) =>
  request<{ asked: string; /** It was everyday talk: her reply, or {"lost"} when the small model has none. */ chat?: { text: string } | { lost: true }; lesson?: string; found: Found[]; written: Written | null }>("ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, before, talk }) });
