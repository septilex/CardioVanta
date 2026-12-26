"use client";

import { SendHorizontal } from "lucide-react";
import { useEffect, useId, useRef, useSyncExternalStore, type ReactNode } from "react";
import { Passage, type DrawLink } from "./Chat";
import { boldWords } from "./engine/keywords";
import type { Step } from "./engine/explain";
import { LONGEST, ask, getChat, subscribeChat, type Message } from "./store";

const IDEAS = ["How does blood flow through the heart?", "What is a heart attack?", "What does an ECG show?", "Can this website replace a doctor?"];
const WORD_MS = 55;
export const STEP_WORD_MS = 90;
const URGENT = /\b(chest (pain|discomfort)|heart attack|cardiac arrest|stroke)\b/i;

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

/** His words appear one after the other while he speaks. They are all in the page from the start, so nothing jumps and a screen reader gets the whole answer. */
function Spoken({ text, about = "", pace = WORD_MS, onDone }: { text: string; about?: string; pace?: number; onDone(): void }) {
  const words = text.split(" ");
  const bold = boldWords(text, about);
  const count = words.length;
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);
  useEffect(() => {
    const timer = window.setTimeout(() => done.current(), count * pace + 250);
    return () => window.clearTimeout(timer);
  }, [count, pace]);
  return (
    <p className="tk-text">
      {words.map((word, i) => {
        const Word = bold[i] ? "strong" : "span";
        return (
          <Word key={i} style={{ animationDelay: `${i * pace}ms` }}>
            {word}{" "}
          </Word>
        );
      })}
    </p>
  );
}

function Answer({ message: m, about, link, children, teaching, spoken, onSpoken }: { message: Message; about: string; link: DrawLink; children?: ReactNode; teaching?: Teaching | null; spoken: boolean; onSpoken(): void }) {
  const steps = teaching && m.steps && m.steps.length > 1 ? m.steps : null;
  const short = m.origin && !m.written ? (steps ? steps.map((s) => s.text).join(" ") : opening(m.text)) : m.text;
  const cut = short !== m.text;
  const names911 = /\b911\b/.test(m.text);
  const reading = [...(cut ? [{ origin: m.origin!, text: m.text, sources: m.sources ?? [], href: m.href }] : []), ...(m.more ?? [])];
  return (
    <>
      {steps ? (
        <Steps key={m.text} steps={steps} about={about} {...teaching!}>
          {children}
        </Steps>
      ) : (
        <>
          <Spoken text={short} about={about} onDone={onSpoken} />
          {children && (
            <div className="tk-actions" inert={!spoken}>
              {children}
            </div>
          )}
        </>
      )}
      {m.note && <p className="tk-small">{m.note}</p>}
      {!m.urgent && (names911 || ((m.written || m.lesson) && URGENT.test(`${about} ${m.text}`))) && (
        <p className="tk-small">If this is happening now, don&apos;t wait for me. Call your local emergency number (911 in the US).</p>
      )}
      {!!m.sources?.length && (
        <p className="tk-small">
          {m.written ? "I wrote this with a small AI from " : m.lesson ? "Written for this website from " : m.origin ? "Quoted from " : "Source: "}
          {m.sources.slice(0, m.lesson ? 4 : 2).map((s, n) => (
            <span key={s.url}>
              {n > 0 && (n === Math.min(m.sources!.length, m.lesson ? 4 : 2) - 1 ? " and " : ", ")}
              {/* A credit can list a whole chain of departments: the first is enough here. */}
              <a href={s.url} target="_blank" rel="noopener" title={s.title}>
                {s.title.split("; ")[0]}
              </a>
            </span>
          ))}
          .{m.written && " I can make mistakes, so check it."}
          {m.lesson && " No doctor has checked it yet."}
        </p>
      )}
      {!!reading.length && (
        <details className="tk-more">
          <summary>{cut ? "Read all of it" : "Read what the sources say"}</summary>
          {reading.map((quote, n) => (
            <div key={n} className="tk-quote">
              <Passage {...quote} link={link} />
            </div>
          ))}
        </details>
      )}
    </>
  );
}

export interface Teaching {
  /** The step he is on. */
  at: number;
  playing: boolean;
  /** How long this step stays after he has said it, so it can be read. Null while he is still speaking. */
  rest: number | null;
  onSaid(): void;
  onStep(at: number): void;
  onPlay(on: boolean): void;
}

/** The answer in steps: every title can be seen, and the step he is on is open. */
function Steps({ steps, about, at, playing, rest, onSaid, onStep, onPlay, children }: Teaching & { steps: readonly Step[]; about: string; children?: ReactNode }) {
  const open = useRef<HTMLLIElement>(null);
  useEffect(() => {
    open.current?.scrollIntoView?.({ block: "nearest" });
  }, [at]);
  const last = at === steps.length - 1;
  return (
    <>
      <ol className="tk-steps">
        {steps.map((s, i) => (
          <li key={i} ref={i === at ? open : undefined} data-state={i === at ? "open" : i < at ? "said" : "next"} aria-current={i === at ? "step" : undefined}>
            <button type="button" className="tk-step" aria-expanded={i === at} onClick={() => onStep(i)}>
              <span aria-hidden="true">{i + 1}</span>
              <b>{s.head}</b>
            </button>
            {i === at && <Spoken text={s.text} about={about} pace={STEP_WORD_MS} onDone={onSaid} />}
          </li>
        ))}
      </ol>
      <div className="tk-actions">
        {last && children}
        <button type="button" data-main={last ? undefined : true} onClick={() => (last ? onStep(0) : onStep(at + 1))}>
          {last ? "Start again" : "Next step"}
          {playing && !last && rest !== null && <i className="tk-rest" style={{ animationDuration: `${rest}ms` }} aria-hidden="true" />}
        </button>
        {!last && (
          <button type="button" onClick={() => onPlay(!playing)}>
            {playing ? "Pause" : "Play"}
          </button>
        )}
      </div>
    </>
  );
}

/** The conversation beside the character: his latest answer in his speech bubble, earlier ones folded away. */
export function Talk({ link, spoken, onSpoken, teaching }: { link: DrawLink; spoken: boolean; onSpoken(): void; teaching?: Teaching | null }) {
  const { messages, busy } = useSyncExternalStore(subscribeChat, getChat, getChat);
  const box = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const id = useId();
  const at = messages.findLastIndex((m) => m.from === "visitor");
  const question = messages[at];
  const reply = messages[at + 1];
  const earlier = messages.slice(0, Math.max(at, 0));

  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
  }, [at]);

  return (
    <section className="tk" aria-label="Ask the Heart Assistant">
      <div className="tk-scroll" ref={scroll}>
        {question && (
          <p className="tk-asked">
            <span className="ha-sr">You asked: </span>
            {question.text}
          </p>
        )}
        <div className="tk-bubble" data-urgent={reply?.urgent} role="log" aria-live="polite" aria-label="His answer">
          {!question ? (
            <>
              <h1>Hi! I&apos;m your heart assistant.</h1>
              <p className="tk-text">What would you like to know about the heart?</p>
            </>
          ) : reply ? (
            <Answer key={at} message={reply} about={reply.asked ?? question.text} link={link} teaching={teaching} spoken={spoken} onSpoken={onSpoken}>
              {reply.urgent ? null : reply.asked ? (
                <button type="button" data-main onClick={() => void ask("Tell me more")}>
                  Tell me more
                </button>
              ) : reply.href ? (
                link(reply.href.to, reply.href.label)
              ) : null}
            </Answer>
          ) : (
            <p className="tk-thinking">
              Let me look that up
              <i aria-hidden="true" />
              <i aria-hidden="true" />
              <i aria-hidden="true" />
            </p>
          )}
        </div>
        {!question && (
          <ul className="tk-ideas" aria-label="Examples">
            {IDEAS.map((idea) => (
              <li key={idea}>
                <button type="button" onClick={() => void ask(idea)}>
                  {idea}
                </button>
              </li>
            ))}
          </ul>
        )}
        {earlier.length > 0 && (
          <details className="tk-more tk-earlier">
            <summary>Earlier questions ({earlier.length / 2})</summary>
            {earlier.map((m, i) => (m.from === "visitor" ? <h2 key={i}>{m.text}</h2> : <p key={i}>{opening(m.text)}</p>))}
          </details>
        )}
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
        <input ref={box} id={id} maxLength={LONGEST} autoComplete="off" placeholder="Ask me about the heart" />
        <button type="submit" disabled={busy} aria-label="Send">
          <SendHorizontal aria-hidden="true" size={20} />
        </button>
      </form>
      <p className="tk-note">A study guide, not medical advice.</p>
    </section>
  );
}
