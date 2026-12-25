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
export interface LibraryStatus {
  sources: number;
  passages: number;
  papers: number;
}

const ON = process.env.LIBRARY_ON === "1";
const WAIT_MS = 8000;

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
/** The passages that match, best first; empty when nothing matches; null when the library is not running here. */
export const askLibrary = async (question: string) =>
  (await request<{ found: Found[] }>("ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }) }))?.found ?? null;
