"use client";

import { SendHorizontal } from "lucide-react";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { LONGEST, ask, getChat, subscribeChat, type Message, type Quote } from "./store";
import "./chat.css";

const IDEAS = {
  case: ["Show the inferior wall", "What if blood pressure were 120?", "How accurate is the ECG model?"],
  other: ["How does the heart work?", "What is a heart attack?", "What does an ECG show?"],
};

/** Always under the question box, whatever is asked. */
export const NOTICE = "In an emergency, call your local emergency number. Maya can't help with one.";

export type DrawLink = (href: string, label: string) => ReactNode;

export const URGENT = /\b(chest (pain|discomfort)|heart attack|cardiac arrest|stroke)\b/i;

/** The first sentences of a long quoted passage. All of it stays one press away. */
export function opening(text: string) {
  if (text.length <= 320) return text;
  let kept = "";
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    if (kept && kept.length + sentence.length > 300) break;
    kept += (kept && " ") + sentence;
  }
  return kept;
}

function SourceLinks({ sources }: { sources?: Message["sources"] }) {
  if (!sources?.length) return null;
  return (
    <p className="hc-sources">
      {sources.length > 1 ? "Sources: " : "Source: "}
      {sources.map((s, n) => (
        <span key={n}>
          {n > 0 && ", "}
          {/* A credit can list a whole chain of departments. The first is enough here. */}
          <a href={s.url} target="_blank" rel="noopener" title={s.title}>
            {s.title.split("; ")[0]}
          </a>
        </span>
      ))}
    </p>
  );
}

/** One quoted passage: where it is from, its words, its sources. */
export function Passage({ origin, text, sources, href, link }: Partial<Quote> & { text: string; link: DrawLink }) {
  return (
    <>
      {origin && <p className="hc-origin">{origin}</p>}
      <p>{text}</p>
      {/\b911\b/.test(text) && <p className="hc-sources">911 is the emergency number in the US. Elsewhere, call your local emergency number.</p>}
      <SourceLinks sources={sources} />
      {href && link(href.to, href.label)}
    </>
  );
}

const FIRST_STEPS = 2;

/** An answer, short first: the rest of it and where it comes from are each one press away. */
function Answer({ message: m, link }: { message: Message; link: DrawLink }) {
  const [all, setAll] = useState(false);
  const steps = m.steps && m.steps.length > 1 ? m.steps : null;
  const short = steps ? "" : opening(m.text);
  const cut = steps ? steps.length > FIRST_STEPS : short !== m.text;
  // What it did, or could not do, comes with a link to act on. After an answer the page is further reading.
  const acts = !!m.mood || !m.sources?.length;
  return (
    <>
      {m.chat === "free" && <p className="hc-origin">Free chat, written by a small AI</p>}
      {m.note && <p className="hc-origin">{m.note}</p>}
      {steps ? (
        <ol className="hc-steps">
          {(all ? steps : steps.slice(0, FIRST_STEPS)).map((s, i) => (
            <li key={i}>
              <strong>{s.head}.</strong> {s.text}
            </li>
          ))}
        </ol>
      ) : (
        <p>{all ? m.text : short}</p>
      )}
      {!m.urgent && (m.alert || /\b911\b/.test(m.text) || ((m.written || m.lesson || m.facts) && URGENT.test(`${m.asked ?? ""} ${m.text}`))) && (
        <p className="hc-now">If this is happening now, don&apos;t wait for me. Call your local emergency number (911 in the US).</p>
      )}
      {cut && (
        <button type="button" className="hc-all" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show less" : "Show the full answer"}
        </button>
      )}
      {acts && m.href && link(m.href.to, m.href.label)}
      {(!!m.sources?.length || !!m.more?.length) && (
        <details className="hc-more">
          <summary>{m.written ? "Written by AI · Sources" : m.sources?.length ? "Sources" : "Closest pages"}</summary>
          {m.written && <p className="hc-sources">Written by a small AI on this computer from these sources. It can make mistakes, so check them.</p>}
          {(m.lesson || m.facts) && <p className="hc-sources">Written for this website. No doctor has checked it yet.</p>}
          {m.origin && <p className="hc-origin">{m.origin}</p>}
          <SourceLinks sources={m.sources} />
          {!acts && m.href && link(m.href.to, m.href.label)}
          {m.more?.map((quote, n) => (
            <div key={n} className="hc-quote">
              <Passage {...quote} link={link} />
            </div>
          ))}
        </details>
      )}
    </>
  );
}

/** Ask box and conversation in the helper's panel. `link` draws a link the way the panel does (it opens a new tab where leaving would lose work). */
export function Chat({ onCase = false, link, next }: { onCase?: boolean; link: DrawLink; /** Shown until something is asked. */ next?: ReactNode }) {
  const { messages, busy } = useSyncExternalStore(subscribeChat, getChat, getChat);
  const log = useRef<HTMLDivElement>(null);
  // Uncontrolled: the panel redraws while someone types, and a controlled box would then lose pasted text.
  const box = useRef<HTMLInputElement>(null);
  const id = useId();

  useEffect(() => {
    // The start of the newest answer, not its end: answers can be longer than the box.
    const last = log.current?.lastElementChild as HTMLElement | null | undefined;
    if (log.current && last) log.current.scrollTop = last.offsetTop - log.current.offsetTop;
  }, [messages, busy]);

  return (
    <section className="hc" aria-label="Ask Maya">
      <div className="hc-log" ref={log} role="log" aria-live="polite" tabIndex={messages.length ? 0 : undefined} aria-label="Conversation">
        {messages.map((m, i) => (
          <div key={i} className="hc-message" data-from={m.from} data-urgent={m.urgent}>
            {m.from === "visitor" ? <p>{m.text}</p> : <Answer message={m} link={link} />}
          </div>
        ))}
        {busy && <p className="hc-busy">Maya is looking that up…</p>}
      </div>
      {!messages.length && (
        <div className="hc-start">
          <p>What would you like to know?</p>
          <ul className="hc-ideas" aria-label="Examples">
            {IDEAS[onCase ? "case" : "other"].map((idea) => (
              <li key={idea}>
                <button type="button" onClick={() => void ask(idea)}>
                  {idea}
                </button>
              </li>
            ))}
          </ul>
          {next}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || !box.current) return;
          void ask(box.current.value);
          box.current.value = "";
        }}
      >
        <label htmlFor={id} className="ha-sr">
          Your question
        </label>
        <input ref={box} id={id} maxLength={LONGEST} autoComplete="off" placeholder="Ask Maya a question" />
        <button type="submit" disabled={busy} aria-label="Send">
          <SendHorizontal aria-hidden="true" size={18} />
        </button>
      </form>
      <p className="hc-notice">{NOTICE}</p>
    </section>
  );
}
