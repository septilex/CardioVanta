"use client";

import { ArrowRight, Volume2, VolumeX } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { heartStage } from "../../lib/heartStage";
import { libraryStatus } from "../../lib/library";
import { getServerVoice, getVoice, goOn, hold, hush, say, setLoud, subscribeVoice } from "../../lib/voice";
import { Bloodstream } from "./Bloodstream";
import type { Act, Buddy } from "./character/buddy";
import type { Step } from "./engine/explain";
import { sceneOf, type View } from "./engine/scene";
import { getChat, isRecorded, subscribeChat, type Message } from "./store";
import { Talk, opening } from "./Talk";
import "./chat.css";
import "./chat-page.css";

// The heart and its engine are large, so they are loaded only when he shows it.
const HeartScene = dynamic(() => import("./HeartScene"), { ssr: false });

const WHOLE: View = { part: null };
const OPENED: View = { part: null, cut: "four-chamber", flow: true, note: "The heart opened, with blood moving through its four chambers." };
const TICKLED = ["Hey, that tickles!", "Boop! Ask me something.", "Careful, I'm all heart!"];
/** Time to read a step, for each of its words. */
const READ_MS = 210;
const LEAST_REST_MS = 2500;
/** A breath between two steps when he is heard: they were listened to, not read. */
const BREATH_MS = 900;
const isReduced = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** What the heart shows at a step. A step that is not about a place keeps the view before it. */
const seeAt = (steps: readonly Step[], at: number) => steps.slice(0, at + 1).findLast((s) => s.see)?.see ?? steps.find((s) => s.see)?.see ?? "";

/** What he does while he says this. */
function actOf(m: Message): Act {
  if (m.urgent) return "warn";
  if (m.mood === "unsure") return "shrug";
  if (m.mood === "hello") return "greet";
  if (m.mood === "thanks") return "approve";
  return m.mood === "done" ? "point" : "explain";
}
/** Coming back to the page, the last answer is there again and so is its heart. */
const firstView = (m?: Message) => (m?.steps ? sceneOf(seeAt(m.steps, 0)) : null);

/** The full-page conversation with the character. It is the same conversation the helper's panel shows. */
export function ChatPage() {
  const { messages, busy } = useSyncExternalStore(subscribeChat, getChat, getChat);
  const place = useRef<HTMLDivElement>(null);
  const buddy = useRef<Buddy | null>(null);
  const [here, setHere] = useState<"coming" | "here" | "flat">("coming");
  const [heart, setHeart] = useState<View | null>(() => firstView(getChat().messages.at(-1)));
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
  useEffect(() => {
    if (line) void say(line, recorded, after);
    return hush;
  }, [line, after, recorded, loud, messages.length]);
  const heard = !!line && voice.text === line ? voice.phase : "off";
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
    setHeart((h) => (h && !h.picked && h.see === now ? h : sceneOf(now)));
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

  const showing = !!heart;
  useEffect(() => buddy.current?.aside(showing), [showing, here]);
  useEffect(() => {
    const him = buddy.current;
    if (!him) return;
    const talking = !!last && last.from === "assistant" && !spoken && heard !== "paused";
    const act = busy ? "think" : last && (talking || last.urgent) ? actOf(last) : "idle";
    him.talk(talking);
    him.act(showing && (act === "explain" || act === "idle") ? "point" : ["shrug", "greet", "approve"].includes(act) ? "idle" : act);
    if (["shrug", "greet", "approve"].includes(act)) him.act(act);
  }, [busy, last, spoken, showing, here, at, heard]);

  useEffect(() => {
    if (!tickle?.text) return;
    const timer = window.setTimeout(() => setTickle((now) => now && { ...now, text: "" }), 1900);
    return () => window.clearTimeout(timer);
  }, [tickle]);

  const onSpoken = useCallback(() => setSpokenAt(getChat().messages.length), []);
  const putAway = useCallback(() => setHeart(null), []);
  return (
    <main className="hcp hc-scope">
      <Bloodstream heart={showing} busy={busy} />
      <div className="hcp-stage" data-heart={showing}>
        {heart && <HeartScene view={heart} beating={beating} onReady={setReady} onView={setHeart} onClose={putAway} />}
        <div className="hcp-him" ref={place} role="img" aria-label="The Heart Assistant, a small heart in a doctor's coat">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {here === "flat" && <img src="/heart-assistant/hero-320.webp" alt="" width={302} height={320} />}
        </div>
        <button type="button" className="hcp-loud" onClick={() => setLoud(!loud)}>
          {loud ? <Volume2 aria-hidden="true" size={18} /> : <VolumeX aria-hidden="true" size={18} />}
          {loud ? "Voice on" : "Voice off"}
        </button>
        {tickle?.text && !last?.urgent && <p className="hcp-tickle">{tickle.text}</p>}
      </div>
      <Talk
        spoken={spoken}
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
