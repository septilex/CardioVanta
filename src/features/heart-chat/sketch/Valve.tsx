"use client";

import { useRef, useState } from "react";
import { Board, Cells, Chips, INK, LINE, Press, RED, placeCells, share, useFrames, type DrawingProps } from "./kit";

type State = "healthy" | "leaky" | "stiff";
const SAYS: Record<State, string> = {
  healthy: "It opens wide, then shuts tight. Blood goes one way only.",
  leaky: "The flaps don't meet, so some blood leaks backwards.",
  stiff: "The flaps can't open all the way, so not enough blood gets through.",
};
const COUNT = 24;
const ROUND = 1.7; // seconds for one beat

let sound: AudioContext | null = null;
/** Two short, low thumps, made here: "lub", then a slightly higher "dub". */
function thump() {
  sound ??= new AudioContext();
  const now = sound.currentTime + 0.05;
  for (const [at, high, long] of [[0, 62, 0.15], [0.32, 88, 0.1], [1.1, 62, 0.15], [1.42, 88, 0.1]] as const) {
    const wave = sound.createOscillator();
    const loud = sound.createGain();
    wave.frequency.setValueAtTime(high * 1.5, now + at);
    wave.frequency.exponentialRampToValueAtTime(high, now + at + long);
    loud.gain.setValueAtTime(0.0001, now + at);
    loud.gain.exponentialRampToValueAtTime(0.9, now + at + 0.015);
    loud.gain.exponentialRampToValueAtTime(0.0001, now + at + long);
    wave.connect(loud).connect(sound.destination);
    wave.start(now + at);
    wave.stop(now + at + long + 0.05);
  }
}

/** A valve seen from the side: two flaps in a passage, with the blood going up. */
export default function Valve({ kind }: DrawingProps) {
  const heard = kind === "lub" || kind === "dub";
  const [state, setState] = useState<State>(kind === "leaky" || kind === "stiff" ? kind : "healthy");
  const flaps = useRef<(SVGGElement | null)[]>([]);
  const cells = useRef<SVGGElement>(null);
  const run = useRef(Array.from({ length: COUNT }, (_, i) => ({ y: i / COUNT, lane: share(i, 7.3) * 2 - 1 })));
  const now = useRef(0);

  useFrames((dt, time) => {
    const phase = (time % ROUND) / ROUND;
    const squeezing = !dt || phase < 0.45;
    const most = state === "stiff" ? 0.3 : 1;
    const least = state === "leaky" ? 0.2 : 0;
    now.current += ((squeezing ? most : least) - now.current) * (dt ? Math.min(1, dt * 16) : 1);
    const turn = now.current * 72;
    flaps.current[0]?.setAttribute("transform", `rotate(${-turn} 222 210)`);
    flaps.current[1]?.setAttribute("transform", `rotate(${turn} 418 210)`);
    const push = squeezing ? now.current * 0.62 : state === "leaky" ? -0.16 : 0;
    placeCells(cells.current, (i) => {
      const c = run.current[i];
      // A stiff valve lets only the cells near its middle through; the others wait under it.
      const waits = state === "stiff" && Math.abs(c.lane) > 0.38 && c.y > 0.3 && c.y < 0.45;
      c.y = (c.y + dt * push * (waits ? 0 : 1) + 1) % 1;
      const near = Math.max(0, 1 - Math.abs(c.y - 0.47) / 0.16);
      const wide = 78 * (1 - near * (1 - Math.max(0.12, now.current)) * 0.85);
      return { x: 320 + c.lane * wide, y: 395 - c.y * 390, color: RED };
    });
  });

  return (
    <Board
      label="A heart valve from the side: two flaps that open and close while blood goes through"
      says={kind === "lub" ? "The two valves between the upper and lower rooms close: lub." : kind === "dub" ? "The two valves at the way out close: dub." : SAYS[state]}
      view="130 4 500 392"
      controls={
        <>
          <Chips<State> label="Compare" value={state} onChange={setState} all={[["healthy", "Healthy"], ["leaky", "Leaky"], ["stiff", "Stiff"]]} />
          {heard && <Press onClick={thump}>Hear lub-dub</Press>}
        </>
      }
    >
      <path d="M150 -10H222V150Q222 190 206 210Q222 240 222 270V410H150ZM490 -10H418V150Q418 190 434 210Q418 240 418 270V410H490Z" fill="#e8444a" {...LINE} />
      <rect x="225" y="-10" width="190" height="420" fill="#ffe4df" />
      <Cells count={COUNT} group={cells} size={12} />
      {[0, 1].map((n) => (
        <g key={n} ref={(el) => void (flaps.current[n] = el)}>
          <path d={n ? "M424 200Q360 176 322 206Q352 222 424 222Z" : "M216 200Q280 176 318 206Q288 222 216 222Z"} fill={state === "stiff" ? "#f6b73c" : "#fff"} {...LINE} />
        </g>
      ))}
      <path d="M560 270V130M536 158L560 130L584 158" fill="none" stroke={INK} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      <text x="560" y="306" textAnchor="middle" className="sk-word">Way out</text>
    </Board>
  );
}
