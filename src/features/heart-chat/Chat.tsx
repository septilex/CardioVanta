"use client";

import { SendHorizontal } from "lucide-react";
import { useEffect, useId, useRef, useSyncExternalStore, type ReactNode } from "react";
import { LONGEST, ask, getChat, subscribeChat, type Message, type Quote } from "./store";
import "./chat.css";

const IDEAS = {
  case: ["Show the inferior wall", "What if blood pressure were 120?", "How accurate is the ECG model?"],
  other: ["What does the left ventricle do?", "What is ST depression?", "What does the percentage mean?"],
};

export type DrawLink = (href: string, label: string) => ReactNode;

/** One quoted passage: where it is from, its words, its sources. */
export function Passage({ origin, text, steps, written, sources, href, link }: Partial<Quote> & { text: string; steps?: Message["steps"]; written?: boolean; link: DrawLink }) {
  return (
    <>
      {origin && <p className="hc-origin">{origin}</p>}
      {steps && steps.length > 1 ? (
        <ol className="hc-steps">
          {steps.map((s, i) => (
            <li key={i}>
              <strong>{s.head}.</strong> {s.text}
            </li>
          ))}
        </ol>
      ) : (
        <p>{text}</p>
      )}
      {written && /\b(chest (pain|discomfort)|heart attack|cardiac arrest|stroke)\b/i.test(text) ? (
        <p className="hc-sources">If this is happening now, don&apos;t wait for me. Call your local emergency number (911 in the US).</p>
      ) : (
        /\b911\b/.test(text) && <p className="hc-sources">911 is the emergency number in the US. Elsewhere, call your local emergency number.</p>
      )}
      {!!sources?.length && (
        <p className="hc-sources">
          {sources.length > 1 ? "Sources: " : "Source: "}
          {sources.map((s, n) => (
            <span key={n}>
              {n > 0 && ", "}
              {/* A credit can list a whole chain of departments. The first is enough here; the passage keeps them all. */}
              <a href={s.url} target="_blank" rel="noopener" title={s.title}>
                {written ? s.title.split("; ")[0] : s.title}
              </a>
            </span>
          ))}
        </p>
      )}
      {written && <p className="hc-sources">Written by a small AI on this computer from these sources. It can make mistakes, so check them.</p>}
      {href && link(href.to, href.label)}
    </>
  );
}

/** Ask box and conversation in the helper's panel. `link` draws a link the way the panel does (it opens a new tab where leaving would lose work). */
export function Chat({ onCase = false, link }: { onCase?: boolean; link: DrawLink }) {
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

  const ideas = !messages.length && (
    <ul className="hc-ideas" aria-label="Examples">
      {IDEAS[onCase ? "case" : "other"].map((idea) => (
        <li key={idea}>
          <button type="button" onClick={() => void ask(idea)}>
            {idea}
          </button>
        </li>
      ))}
    </ul>
  );
  return (
    <section className="hc" aria-label="Ask the Heart Assistant">
      <div className="hc-log" ref={log} role="log" aria-live="polite" tabIndex={messages.length ? 0 : undefined} aria-label="Conversation">
        {messages.map((m, i) => (
          <div key={i} className="hc-message" data-from={m.from} data-urgent={m.urgent}>
            {m.note && <p className="hc-origin">{m.note}</p>}
            <Passage {...m} link={link} />
            {!!m.more?.length && (
              <details className="hc-more">
                <summary>{m.written ? "Read what the sources say" : "More from the library"} ({m.more.length})</summary>
                {m.more.map((quote, n) => (
                  <div key={n} className="hc-quote">
                    <Passage {...quote} link={link} />
                  </div>
                ))}
              </details>
            )}
          </div>
        ))}
        {busy && <p className="hc-busy">Working on it…</p>}
      </div>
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
        <input ref={box} id={id} maxLength={LONGEST} autoComplete="off" placeholder="Ask about the heart or this site" />
        <button type="submit" disabled={busy} aria-label="Send">
          <SendHorizontal aria-hidden="true" size={18} />
        </button>
      </form>
      {ideas}
    </section>
  );
}
