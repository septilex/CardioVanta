"use client";

import { SendHorizontal } from "lucide-react";
import { useEffect, useId, useRef, useSyncExternalStore, type ReactNode } from "react";
import { LONGEST, ask, getChat, subscribeChat } from "./store";
import "./chat.css";

const IDEAS = {
  case: ["Show the inferior wall", "What if blood pressure were 120?", "How accurate is the ECG model?"],
  other: ["What does the left ventricle do?", "What is ST depression?", "What does the percentage mean?"],
};

/** Ask box and conversation. `link` draws a link the way the panel does (it opens a new tab where leaving would lose work). */
export function Chat({ onCase, link }: { onCase: boolean; link(href: string, label: string): ReactNode }) {
  const { messages, busy } = useSyncExternalStore(subscribeChat, getChat, getChat);
  const log = useRef<HTMLDivElement>(null);
  // Uncontrolled: the panel redraws while someone types, and a controlled box would then lose pasted text.
  const box = useRef<HTMLInputElement>(null);
  const id = useId();

  useEffect(() => {
    // The start of the newest answer, not its end: answers can be longer than the box.
    const last = log.current?.lastElementChild as HTMLElement | null;
    if (log.current && last) log.current.scrollTop = last.offsetTop - log.current.offsetTop;
  }, [messages, busy]);

  return (
    <section className="hc" aria-label="Ask the Heart Assistant">
      <div className="hc-log" ref={log} role="log" aria-live="polite" tabIndex={messages.length ? 0 : undefined} aria-label="Conversation">
        {messages.map((m, i) => (
          <div key={i} className="hc-message" data-from={m.from} data-urgent={m.urgent}>
            <p>{m.text}</p>
            {!!m.sources?.length && (
              <p className="hc-sources">
                {m.sources.length > 1 ? "Sources: " : "Source: "}
                {m.sources.map((s, n) => (
                  <span key={s.url}>
                    {n > 0 && ", "}
                    <a href={s.url} target="_blank" rel="noopener">
                      {s.title}
                    </a>
                  </span>
                ))}
              </p>
            )}
            {m.href && link(m.href.to, m.href.label)}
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
      {!messages.length && (
        <ul className="hc-ideas" aria-label="Examples">
          {IDEAS[onCase ? "case" : "other"].map((idea) => (
            <li key={idea}>
              <button type="button" onClick={() => void ask(idea)}>
                {idea}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
