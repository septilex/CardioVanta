"use client";

import { ArrowRight } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { heartStage } from "../../lib/heartStage";
import { libraryStatus } from "../../lib/library";
import { getServerVoice, getVoice, goOn, hold, hush, say, subscribeVoice } from "../../lib/voice";
import type { Act, Buddy } from "./character/buddy";
import type { Step } from "./engine/explain";
import { sceneOf, type View } from "./engine/scene";
import { drawingAt } from "./sketch/plan";
import { getChat, isRecorded, subscribeChat, type Message } from "./store";
import { Talk } from "./Talk";
import { opening } from "./Chat";
import "./chat.css";
import "./chat-page.css";

// The heart and its engine are large, so they are loaded only when he shows it.
const HeartScene = dynamic(() => import("./HeartScene"), { ssr: false });

// Light drawings for most steps: the heart stays for what is about its shape.
const Sketch = dynamic(() => import("./sketch/Sketch"), { ssr: false });

const WHOLE: View = { part: null };
const OPENED: View = { part: null, cut: "four-chamber", flow: true, note: "The heart opened, with blood moving through its four chambers." };
const TICKLED = ["Hey, that tickles!", "Boop! Ask me something.", "Careful, I'm all heart!"];
/** Time to read a step, for each of its words. */
const READ_MS = 210;
const LEAST_REST_MS = 2500;
/** A breath between two steps when he is heard: they were listened to, not read. */
const BREATH_MS = 900;
/** The page changes colour with every step, so each one is a poster of its own (chat-page.css). */
const GROUNDS = ["blue", "yellow", "green", "pink", "yellow"] as const;
/** Small talk has one colour for its mood. White is kept for an emergency. */
const MOODS = { friendly: "yellow", calm: "calm", better: "green", fun: "pink" } as const;
const isReduced = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** What the heart shows at a step. A step that is not about a place keeps the view before it. */
const seeAt = (steps: readonly Step[], at: number) => steps.slice(0, at + 1).findLast((s) => s.see)?.see ?? steps.find((s) => s.see)?.see ?? "";

/** What he does while he says this. */
function actOf(m: Message): Act {
  if (m.urgent) return "warn";
  if (m.feels?.feel === "calm") return "comfort";
  if (m.feels?.feel === "better") return "approve";
  if (m.mood === "unsure") return "shrug";
  if (m.mood === "hello") return "greet";
  if (m.mood === "thanks") return "approve";
  return m.mood === "done" ? "point" : "explain";
}
/** The drawing beside a step; an empty text when the 3D heart stands there. */
const drawnAt = (all: readonly Message[], at: number) => {
  const m = all.at(-1);
  return m?.steps && !m.urgent ? drawingAt({ steps: m.steps, lesson: m.lesson, question: m.asked ?? all.at(-2)?.text ?? "" }, at) : "";
};
/** Coming back to the page, the last answer is there again and so is its heart. */
const firstView = (all: readonly Message[]) => (all.at(-1)?.steps && !drawnAt(all, 0) ? sceneOf(seeAt(all.at(-1)!.steps!, 0)) : null);

/** The full-page conversation with the character. It is the same conversation the helper's panel shows. */
export function ChatPage() {
  const { messages, busy } = useSyncExternalStore(subscribeChat, getChat, getChat);
  const place = useRef<HTMLDivElement>(null);
  const buddy = useRef<Buddy | null>(null);
  const [here, setHere] = useState<"coming" | "here" | "flat">("coming");
  const [heart, setHeart] = useState<View | null>(() => firstView(getChat().messages));
  const [beating, setBeating] = useState(true);
  const [spokenAt, setSpokenAt] = useState(0); // how many messages there were when he last finished speaking
  const [tickle, setTickle] = useState<{ text: string; n: number } | null>(null);
  const last = messages.at(-1);
  const spokenOnce = !busy && spokenAt === messages.length;
  // He explains in steps, and the heart changes with every step.
  const [ready, setReady] = useState(false);
  const [at, setAt] = useState(0);
  const [said, setSaid] = useState(false);
  const [playing, setPlaying] = useState(true);
  const steps = !busy && last?.steps && last.steps.length > 1 ? last.steps : null;
  const words = steps?.[at]?.text.split(" ").length ?? 0;
  // He says the step he is on, or a short answer whole. An answer from before this visit to the page stays silent.
  const voice = useSyncExternalStore(subscribeVoice, getVoice, getServerVoice);
  const [before] = useState(() => getChat().messages.length);
  const reply = !busy && last?.from === "assistant" && messages.length > before ? last : null;
  const line = !reply ? "" : steps ? (steps[at]?.text ?? "") : reply.origin && !reply.written ? opening(reply.text) : reply.text;
  const after = steps?.[at + 1]?.text;
  const recorded = !!reply && isRecorded(reply);
  const { loud, ear } = voice;
  const tone = reply?.feels?.feel === "calm" || last?.urgent ? "calm" : reply?.chat ? "fun" : "plain";
  useEffect(() => {
    if (line) void say(line, recorded, after, tone);
    return hush;
  }, [line, after, recorded, tone, loud, messages.length]);
  const heard = !!line && voice.text === line ? voice.phase : "off";
  // Words and voice come together: until her voice is made, she is still thinking.
  const waiting = !!line && !recorded && loud && at === 0 && (voice.text !== line || (heard === "loading" && !voice.late));
  const sounding = heard === "loading" || heard === "playing" || heard === "paused";
  const rest = heard === "done" ? BREATH_MS : Math.max(LEAST_REST_MS, words * READ_MS);
  const spoken = (steps ? said : spokenOnce) && !sounding;

  const [hears, setHears] = useState(false);
  useEffect(() => {
    // Wakes the model that writes the answers. His voice and ears wake a moment later than the library.
    let timer = 0;
    const look = (tries: number) =>
      void libraryStatus().then((s) => {
        setHears(!!s?.hears);
        if (s && !s.hears && tries) timer = window.setTimeout(() => look(tries - 1), 4000);
      });
    look(5);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    let gone = false;
    const reduced = isReduced();
    const onPoke = () => setTickle((now) => ({ n: (now?.n ?? 0) + 1, text: TICKLED[(now?.n ?? 0) % TICKLED.length] }));
    void import("./character/buddy")
      .then(({ createBuddy }) => {
        if (gone || !place.current) return;
        buddy.current = createBuddy(place.current, { reduced, onPoke });
        if (!getChat().messages.length) buddy.current.act("greet");
        setHere("here");
      })
      .catch(() => !gone && setHere("flat"));
    return () => {
      gone = true;
      buddy.current?.dispose();
      buddy.current = null;
    };
  }, []);

  // Commands such as "show the aorta" and "open the heart" reach the heart through here, whether or not it is on show.
  useEffect(() => {
    heartStage.current = {
      cases: false,
      opens: true,
      show: (id) => setHeart({ part: id }),
      beat: (on) => {
        setBeating(on);
        setHeart((now) => now ?? WHOLE);
      },
      flow: (on) => setHeart(on ? OPENED : WHOLE),
      reveal: () => {},
    };
    return () => {
      heartStage.current = null;
    };
  }, []);

  const showStep = useCallback((all: readonly Step[], next: number) => {
    const now = seeAt(all, next);
    setAt(next);
    setSaid(false);
    // The same view as before is left alone, unless the visitor pressed another part meanwhile.
    // Where a drawing explains it, the heart is taken away: loading and drawing it is the heaviest work on this page.
    const drawn = drawnAt(getChat().messages, next);
    setHeart((h) => (drawn ? null : h && !h.picked && h.see === now ? h : sceneOf(now)));
  }, [setAt, setSaid, setHeart]);
  // The heart comes up with an answer in steps and goes away with one that has no place in it.
  useEffect(() => {
    let seen = getChat().messages.length;
    return subscribeChat(() => {
      const now = getChat().messages;
      if (now.length === seen) return;
      seen = now.length;
      const newest = now.at(-1);
      if (!newest || newest.from === "visitor") return;
      if (newest.steps && newest.steps.length) {
        setPlaying(!isReduced());
        setBeating(true);
        showStep(newest.steps, 0);
      } else if (newest.mood !== "done") setHeart(null);
    });
  }, [showStep]);
  const resting = !!steps && said && !sounding && ear === "idle" && (!heart || ready);
  const next = resting && playing && at < steps.length - 1 ? at + 1 : 0;
  useEffect(() => {
    if (!next || !steps) return;
    const timer = window.setTimeout(() => showStep(steps, next), rest);
    return () => window.clearTimeout(timer);
  }, [next, steps, rest, showStep]);

  const drawing = heart || busy || waiting ? "" : drawnAt(messages, steps ? at : 0);
  const place3d = drawing && last?.steps ? seeAt(last.steps, steps ? at : 0) : "";
  const showing = !!heart || !!drawing;
  useEffect(() => {
    const him = buddy.current;
    if (!him) return;
    const talking = !!last && last.from === "assistant" && !spoken && !waiting && heard !== "paused";
    const act = busy || waiting ? "think" : last && (talking || last.urgent) ? actOf(last) : "idle";
    him.talk(talking);
    him.act(showing && ["explain", "idle", "comfort"].includes(act) ? "point" : ["shrug", "greet", "approve"].includes(act) ? "idle" : act);
    if (["shrug", "greet", "approve"].includes(act)) him.act(act);
  }, [busy, waiting, last, spoken, showing, here, at, heard]);

  useEffect(() => {
    if (!tickle?.text) return;
    const timer = window.setTimeout(() => setTickle((now) => now && { ...now, text: "" }), 1900);
    return () => window.clearTimeout(timer);
  }, [tickle]);

  const onSpoken = useCallback(() => setSpokenAt(getChat().messages.length), []);
  const putAway = useCallback(() => setHeart(null), []);
  // While she thinks, the mood of the talk stays on the page.
  const mood = (busy ? messages.findLast((m) => m.from === "assistant") : last)?.feels?.feel;
  const ground = !last ? "yellow" : last.urgent ? "white" : mood ? MOODS[mood] : busy ? "yellow" : GROUNDS[steps ? at % GROUNDS.length : 0];
  return (
    <main className="hcp hc-scope" data-ground={ground} data-showing={showing || undefined}>
      <div className="hcp-stage">
        <div className="hcp-him" ref={place} role="img" aria-label="Maya, a small heart in a doctor's coat">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {here === "flat" && <img src="/heart-assistant/hero-320.webp" alt="" width={302} height={320} />}
        </div>
        {tickle?.text && !last?.urgent && <p className="hcp-tickle">{tickle.text}</p>}
      </div>
      <Talk
        heart={
          heart ? (
            <HeartScene view={heart} beating={beating} onReady={setReady} onView={setHeart} onClose={putAway} />
          ) : drawing ? (
            <Sketch
              draw={drawing}
              onTouch={() => setPlaying(false)}
              onHeart={
                place3d
                  ? () => {
                      setPlaying(false);
                      setHeart(sceneOf(place3d));
                    }
                  : undefined
              }
            />
          ) : null
        }
        spoken={spoken}
        waiting={waiting}
        hears={hears}
        seconds={heard === "playing" || heard === "paused" || heard === "done" ? voice.seconds : 0}
        teaching={
          steps && {
            at,
            playing,
            rest: resting ? rest : null,
            onSaid: () => {
              setSaid(true);
              onSpoken();
            },
            onStep: (to) => {
              if (to === at) return;
              setPlaying(to === at + 1 && playing); // looking back stops him from walking on
              showStep(steps, to);
            },
            onPlay: (on) => {
              setPlaying(on);
              if (on) goOn();
              else hold();
            },
          }
        }
        onSpoken={onSpoken}
        link={(href, label) => (
          <Link href={href} className="ha-source">
            {label}
            <ArrowRight aria-hidden="true" size={15} />
          </Link>
        )}
      />
    </main>
  );
}
