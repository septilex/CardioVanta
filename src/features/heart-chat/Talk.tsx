"use client";

import { ArrowRight, Mic, Square } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { getServerVoice, getVoice, listen, stopListening, subscribeVoice } from "../../lib/voice";
import { NOTICE, Passage, URGENT, opening, type DrawLink } from "./Chat";
import { boldWords } from "./engine/keywords";
import type { Step } from "./engine/explain";
import { LONGEST, ask, getChat, subscribeChat, type Message } from "./store";

const IDEAS = ["How does blood flow through the heart?", "What is a heart attack?", "What does an ECG show?", "Can this website replace a doctor?"];
const WORD_MS = 55;
const SEEN_MS = 700;
export const STEP_WORD_MS = 90;

/** His words appear one after the other while he speaks. They are all in the page from the start, so nothing jumps and a screen reader gets the whole answer. */
function Spoken({ text, about = "", pace: usual = WORD_MS, seconds = 0, plain = false, onDone }: { text: string; about?: string; pace?: number; seconds?: number; /** No words in bold. */ plain?: boolean; onDone(): void }) {
  const words = text.split(" ");
  // Heard, the words appear as he says them.
  const pace = seconds ? Math.round((seconds * 950) / words.length) : usual;
  const bold = useMemo(() => boldWords(text, about), [text, about]);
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
        const Word = bold[i] && !plain ? "strong" : "span";
        return (
          <Word key={i} style={{ animationDelay: `${i * pace}ms` }}>
            {word}{" "}
          </Word>
        );
      })}
    </p>
  );
}

/** Longer words are set smaller, so that the title leaves room for the heart. */
const sizeOf = (text: string) => (text.length > 60 ? "small" : text.length > 24 ? "medium" : undefined);
/** The question in the poster's big letters. */
const Asked = ({ text }: { text: string }) => (
  <h1 data-size={sizeOf(text)}>
    <span className="ha-sr">You asked: </span>
    {text.charAt(0).toUpperCase() + text.slice(1)}
  </h1>
);

/** One answer as a poster: the top holds the big words, the body what she says about them. The heart stands beside the body. */
function Answer({ message: m, asked, link, children, teaching, seconds, spoken, onSpoken }: { seconds: number; message: Message; asked: string; link: DrawLink; children?: ReactNode; teaching?: Teaching | null; spoken: boolean; onSpoken(): void }) {
  const about = m.asked ?? asked;
  const steps = teaching && m.steps && m.steps.length > 1 ? m.steps : null;
  const short = m.origin && !m.written ? (steps ? steps.map((s) => s.text).join(" ") : opening(m.text)) : m.text;
  const cut = short !== m.text;
  // Written here from the sources, not quoted.
  const ours = m.lesson || m.facts;
  const names911 = /\b911\b/.test(m.text);
  const reading = [...(cut ? [{ origin: m.origin!, text: m.text, sources: m.sources ?? [], href: m.href }] : []), ...(m.more ?? [])];
  // The fact map names every page it used.
  const shown = m.sources?.slice(0, m.facts ? undefined : ours ? 4 : 2) ?? [];
  // Everyday talk: what she says is the big text, not the visitor's own words, and nothing is explained in steps.
  if (m.chat)
    return (
      <div className="tk-top tk-chat">
        <p className="tk-asked">
          <span className="ha-sr">You said: </span>
          {asked}
        </p>
        <Spoken text={m.text} seconds={seconds} plain onDone={onSpoken} />
        {m.chat === "free" && <p className="tk-small">Free chat, written by a small AI on this computer. It can be wrong.</p>}
      </div>
    );
  const credit = !!m.sources?.length && (
    <>
      {m.written ? "I wrote this with a small AI from " : ours ? "Written for this website from " : m.origin ? "Quoted from " : "Source: "}
      {shown.map((s, n) => (
        <span key={s.url}>
          {n > 0 && (n === shown.length - 1 ? " and " : ", ")}
          {/* A credit can list a whole chain of departments: the first is enough here. */}
          <a href={s.url} target="_blank" rel="noopener" title={s.title}>
            {s.title.split("; ")[0]}
          </a>
        </span>
      ))}
      .{m.written && " I can make mistakes, so check it."}
    </>
  );
  return (
    <>
      <div className="tk-top">
        {steps ? <StepTop steps={steps} asked={asked} at={teaching!.at} onStep={teaching!.onStep} /> : <Asked text={asked} />}
      </div>
      <div className="tk-body">
        {steps ? (
          <StepBody steps={steps} about={about} seconds={seconds} {...teaching!}>
            {children}
          </StepBody>
        ) : (
          <>
            <Spoken text={short} about={about} seconds={seconds} onDone={onSpoken} />
            {children && (
              <div className="tk-actions" inert={!spoken}>
                {children}
              </div>
            )}
          </>
        )}
        {m.note && <p className="tk-small">{m.note}</p>}
        {!m.urgent && (m.alert || names911 || ((m.written || ours) && URGENT.test(`${about} ${m.text}`))) && (
          <p className="tk-small">If this is happening now, don&apos;t wait for me. Call your local emergency number (911 in the US).</p>
        )}
        {credit && !ours && <p className="tk-small">{credit}</p>}
        {credit && ours && (
          <details className="tk-more">
            <summary>Sources (no doctor has checked this yet)</summary>
            <p className="tk-small">{credit}</p>
          </details>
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
      </div>
    </>
  );
}

export interface Teaching {
  /** The step he is on. */
  at: number;
  playing: boolean;
  /** How long this step stays after he has said it, so it can be read. Null while he is still speaking. */
  rest: number | null;
  /** How long his voice takes to say this step; 0 when he is not heard. */
  seconds?: number;
  onSaid(): void;
  onStep(at: number): void;
  onPlay(on: boolean): void;
}

/** One bar for each step, and the title of the step she is on. */
function StepTop({ steps, asked, at, onStep }: { steps: readonly Step[]; asked: string; at: number; onStep(at: number): void }) {
  return (
    <>
      <ol className="tk-steps">
        {steps.map((s, i) => (
          <li key={i} aria-current={i === at ? "step" : undefined} data-reached={i <= at || undefined}>
            <button type="button" aria-label={`Step ${i + 1}: ${s.head}`} title={s.head} onClick={() => onStep(i)} />
          </li>
        ))}
      </ol>
      <p className="tk-asked">
        <span className="ha-sr">You asked: </span>
        {asked}
      </p>
      <h1 key={at} data-size={sizeOf(steps[at].head)} style={{ "--longest": Math.max(...steps[at].head.split(/[\s-]/).map((w) => w.length)) } as CSSProperties}>{steps[at].head}</h1>
    </>
  );
}

function StepBody({ steps, about, at, playing, rest, seconds, onSaid, onStep, onPlay, children }: Teaching & { steps: readonly Step[]; about: string; children?: ReactNode }) {
  const last = at === steps.length - 1;
  return (
    <>
      <Spoken key={at} text={steps[at].text} about={about} pace={STEP_WORD_MS} seconds={seconds} onDone={onSaid} />
      <div className="tk-actions">
        <button type="button" data-main onClick={() => onStep(last ? 0 : at + 1)}>
          {last ? "Start again" : "Next"}
          {!last && <ArrowRight aria-hidden="true" size={22} />}
          {playing && !last && rest !== null && <i className="tk-rest" style={{ animationDuration: `${rest}ms` }} aria-hidden="true" />}
        </button>
        {!last && (
          <button type="button" onClick={() => onPlay(!playing)}>
            {playing ? "Pause" : "Play"}
          </button>
        )}
        {last && children}
      </div>
    </>
  );
}

/** The conversation beside the character: the latest answer as a poster, with the heart in it, and earlier ones folded away. */
export function Talk({ heart, link, spoken, onSpoken, teaching, hears = false, seconds = 0, waiting = false }: { /** The answer is there, but her voice is still being made. */ waiting?: boolean; /** The interactive drawing or the 3D heart, when one is on show. */ heart?: ReactNode; link: DrawLink; spoken: boolean; onSpoken(): void; teaching?: Teaching | null; /** A spoken question can be understood here. */ hears?: boolean; seconds?: number }) {
  const { ear } = useSyncExternalStore(subscribeVoice, getVoice, getServerVoice);
  const [trouble, setTrouble] = useState("");
  const hear = async () => {
    setTrouble("");
    try {
      const text = await listen();
      if (!text) return setTrouble("I didn't hear a question. Press the microphone and try again.");
      if (box.current) box.current.value = text;
      await new Promise((r) => window.setTimeout(r, SEEN_MS)); // what he heard can be read before it is sent
      if (box.current) box.current.value = "";
      await ask(text);
    } catch {
      setTrouble("I can't hear you. Allow the microphone for this page, or type your question.");
    }
  };
  const { messages, busy } = useSyncExternalStore(subscribeChat, getChat, getChat);
  const box = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const id = useId();
  const at = messages.findLastIndex((m) => m.from === "visitor");
  const question = messages[at];
  const reply = waiting ? undefined : messages[at + 1];
  const earlier = messages.slice(0, Math.max(at, 0));

  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
  }, [at, teaching?.at]);

  return (
    <section className="tk" aria-label="Ask Maya">
      <div className="tk-scroll" ref={scroll} data-heart={!!heart}>
        <div className="tk-poster" data-urgent={reply?.urgent} role="log" aria-live="polite" aria-label="Maya's answer">
          {!question ? (
            <div className="tk-top tk-hello">
              <h1>
                Hi! I&apos;m <br />
                Maya.
              </h1>
              <p className="ha-sr">What would you like to know about the heart?</p>
            </div>
          ) : reply ? (
            <Answer key={at} message={reply} asked={question.text} link={link} teaching={teaching} seconds={seconds} spoken={spoken} onSpoken={onSpoken}>
              {reply.urgent ? null : reply.asked ? (
                <button type="button" data-main={!teaching || undefined} onClick={() => void ask("Tell me more")}>
                  Tell me more
                </button>
              ) : reply.href ? (
                link(reply.href.to, reply.href.label)
              ) : null}
            </Answer>
          ) : (
            <div className="tk-top">
              <Asked text={question.text} />
              <p className="tk-thinking">
                <span className="ha-sr">Let me look that up</span>
                <i aria-hidden="true" />
                <i aria-hidden="true" />
                <i aria-hidden="true" />
              </p>
            </div>
          )}
        </div>
        {heart}
        {!question && (
          <ul className="tk-ideas" aria-label="Examples">
            {IDEAS.map((idea) => (
              <li key={idea}>
                <button type="button" onClick={() => void ask(idea)}>
                  {idea}
                  <ArrowRight aria-hidden="true" size={22} />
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
        <input ref={box} id={id} maxLength={LONGEST} autoComplete="off" placeholder={ear === "opening" ? "One moment…" : ear === "listening" ? "I'm listening…" : ear === "understanding" ? "Let me think what you said…" : "Ask about the heart, or just talk to me"} />
        {hears && (
          <button type="button" className="tk-mic" data-ear={ear} disabled={busy || ear === "understanding" || ear === "opening"} aria-label={ear === "listening" ? "Stop listening" : "Ask with your voice"} title="Your voice stays on this computer and is not saved" onClick={() => (ear === "listening" ? stopListening() : void hear())}>
            {ear === "listening" ? <Square aria-hidden="true" size={16} fill="currentColor" /> : <Mic aria-hidden="true" size={22} />}
          </button>
        )}
        <button type="submit" disabled={busy} aria-label="Send">
          <ArrowRight aria-hidden="true" size={22} />
        </button>
      </form>
      <p className="tk-note" role="status">
        {trouble || "A study guide, not medical advice."}
      </p>
      <p className="tk-note">{NOTICE}</p>
    </section>
  );
}
