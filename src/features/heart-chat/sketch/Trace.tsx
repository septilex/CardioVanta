"use client";

import { useMemo, useRef, useState } from "react";
import { Board, Chips, INK, LINE, Press, RED, share, useFrames, type DrawingProps } from "./kit";

type Rhythm = "steady" | "fast" | "slow" | "uneven" | "chaos";
const SAYS: Record<Rhythm, string> = {
  steady: "A steady rhythm: the same space between all the beats.",
  fast: "Too fast is called tachycardia.",
  slow: "Too slow is called bradycardia.",
  uneven: "No two spaces are alike, and the small wave before each spike is gone. This is how AFib looks.",
  chaos: "The signals are chaotic, so the heart can't pump.",
};
const GAP = { steady: 0.86, fast: 0.45, slow: 1.5 };
const SPEED = 150; // of the drawing's own units in a second
const LONG = 12; // seconds until it starts over
const hump = (t: number, wide: number, high: number) => high * Math.exp(-((t / wide) ** 2));

function record(rhythm: Rhythm, paced: boolean) {
  const beats: number[] = [];
  if (rhythm === "uneven") for (let t = 0.3, i = 0; t < LONG - 0.35; t += 0.38 + share(i++, 12.9) * 0.75) beats.push(t);
  else if (rhythm !== "chaos") {
    const count = Math.round(LONG / GAP[rhythm]);
    for (let i = 0; i < count; i++) beats.push(((i + 0.4) * LONG) / count);
  }
  const at = (t: number) => {
    if (rhythm === "chaos") return Math.sin(t * 27) * 24 + Math.sin(t * 38.7) * 20 + Math.sin(t * 17.3) * 15;
    let y = rhythm === "uneven" ? Math.sin(t * 46) * 3 + Math.sin(t * 31) * 2 : 0;
    for (const beat of beats) {
      const d = t - beat;
      if (d < -0.3 || d > 0.5) continue;
      y += (rhythm === "uneven" ? 0 : hump(d + 0.17, 0.03, 13)) - hump(d + 0.035, 0.011, 13) + hump(d, 0.013, 96) - hump(d - 0.036, 0.012, 26) + hump(d - 0.27, 0.05, 20);
    }
    return y;
  };
  const points = Array.from({ length: LONG * 100 + 1 }, (_, i) => `${(i / 100) * SPEED} ${(170 - at(i / 100)).toFixed(1)}`);
  return { beats, line: `M${points.join("L")}`, sparks: paced ? beats.map((b) => `M${(b - 0.055) * SPEED} 235V110`).join("") : "" };
}

/** A running ECG and a heart that beats with it. */
export default function Trace({ kind }: DrawingProps) {
  const pacer = kind === "pace";
  const shock = kind === "shock";
  const [rhythm, setRhythm] = useState<Rhythm>(pacer ? "slow" : shock ? "chaos" : kind in SAYS ? (kind as Rhythm) : "steady");
  const [flash, setFlash] = useState(0);
  const helped = (pacer || shock) && rhythm === "steady";
  const { beats, line, sparks } = useMemo(() => record(rhythm, pacer && rhythm === "steady"), [rhythm, pacer]);
  const paper = useRef<SVGGElement>(null);
  const heart = useRef<SVGGElement>(null);
  const start = useRef(0);

  useFrames((dt, time) => {
    start.current ||= time;
    const t = (time - start.current) % LONG;
    paper.current?.setAttribute("transform", `translate(${(-t * SPEED).toFixed(1)} 0)`);
    const now = (t + 420 / SPEED) % LONG; // the beat that passes the mark
    const since = Math.min(...beats.map((b) => (now - b + LONG) % LONG));
    const size = rhythm === "chaos" ? 1 + 0.03 * Math.sin(time * 40) : 1 + 0.22 * Math.exp(-since * 9);
    heart.current?.setAttribute("transform", `translate(540 332) scale(${(size * 1.5).toFixed(3)})`);
  });
  const says = pacer && helped ? "The pacemaker's small pulses, the thin lines, prompt every beat." : pacer ? "The heart beats too slowly." : shock && helped ? "The shock can bring back a normal rhythm." : SAYS[rhythm];
  return (
    <Board
      label={`An ECG that is running. ${SAYS[rhythm]}`}
      says={says}
      view="0 10 640 380"
      controls={
        pacer ? <Press pressed={helped} onClick={() => setRhythm(helped ? "slow" : "steady")}>{helped ? "Turn it off" : "Turn on the pacemaker"}</Press>
        : shock ? <Press pressed={helped} onClick={() => { setRhythm(helped ? "chaos" : "steady"); setFlash(flash + 1); }}>{helped ? "Start again" : "Give a shock"}</Press>
        : <Chips<Rhythm> label="Rhythm" value={rhythm} onChange={setRhythm} all={[["steady", "Steady"], ["fast", "Fast"], ["slow", "Slow"], ["uneven", "Uneven"]]} />
      }
    >
      <clipPath id="sk-screen"><rect x="24" y="28" width="592" height="250" rx="26" /></clipPath>
      <rect x="24" y="28" width="592" height="250" rx="26" fill="#fff" {...LINE} />
      <g clipPath="url(#sk-screen)">
        <path d={`${Array.from({ length: 14 }, (_, i) => `M${64 + i * 40} 28V278`).join("")}${Array.from({ length: 6 }, (_, i) => `M24 ${68 + i * 40}H616`).join("")}`} stroke="#ffcfd0" strokeWidth="2" />
        <g ref={paper} fill="none" strokeLinejoin="round">
          {[0, LONG * SPEED].map((x) => (
            <g key={x} transform={`translate(${x} 0)`}>
              <path d={sparks} stroke="#2f6fe0" strokeWidth="4" />
              <path d={line} stroke={INK} strokeWidth="5" />
            </g>
          ))}
        </g>
        {flash > 0 && <rect key={flash} className="sk-flash" x="24" y="28" width="592" height="250" fill="#ffe14d" />}
      </g>
      <path d="M420 278V292" {...LINE} />
      <path d="M24 332H470" stroke={INK} strokeWidth="5" strokeDasharray="2 16" strokeLinecap="round" />
      <g ref={heart} transform="translate(540 332) scale(1.5)"><path d="M0 24C-34 2 -30 -24 -12 -24C-4 -24 0 -18 0 -13C0 -18 4 -24 12 -24C30 -24 34 2 0 24Z" fill={RED} {...LINE} strokeWidth={3.5} /></g>
    </Board>
  );
}
