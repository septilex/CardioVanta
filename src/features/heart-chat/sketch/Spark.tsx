"use client";

import { useRef, useState } from "react";
import { Board, INK, LINE, PLAQUE, Press, Slider, WINE, clamp, useFrames, type DrawingProps } from "./kit";

const PARTS = [
  { id: "sa", from: 0, says: "The spark starts in the sinoatrial node." },
  { id: "atria", from: 0.12, says: "It crosses the upper rooms, and they squeeze." },
  { id: "av", from: 0.3, says: "A short pause, so the lower rooms can fill." },
  { id: "ventricles", from: 0.42, says: "It runs down the walls, and the lower rooms squeeze." },
  { id: "rest", from: 0.68, says: "Everything relaxes, ready for the next beat." },
] as const;
/** The line an ECG draws during this beat. */
const wave = (t: number) => {
  const hump = (at: number, wide: number, high: number) => high * Math.exp(-(((t - at) / wide) ** 2));
  return hump(0.2, 0.035, 14) - hump(0.425, 0.01, 10) + hump(0.455, 0.012, 74) - hump(0.488, 0.012, 20) + hump(0.7, 0.05, 22);
};
const TRACE = `M${Array.from({ length: 281 }, (_, i) => `${40 + i * 2} ${(356 - wave(i / 280)).toFixed(1)}`).join("L")}`;

/** One heartbeat in slow motion: the spark, the squeeze it causes, and the line it draws. */
export default function Spark({ kind }: DrawingProps) {
  const [at, setAt] = useState<number>(PARTS.find((p) => p.id === kind)?.from ?? 0);
  const [alone, setAlone] = useState(true); // it plays by itself until the visitor takes over
  const time = useRef(at);
  const art = useRef<SVGGElement>(null);
  const [part, setPart] = useState(PARTS.findLastIndex((p) => p.from <= at));

  useFrames((dt) => {
    if (alone) {
      time.current = (time.current + dt / 6) % 1;
      const now = PARTS.findLastIndex((p) => p.from <= time.current);
      if (now !== part) setPart(now);
    }
    const t = time.current;
    const el = Object.fromEntries([...(art.current?.querySelectorAll("[data-part]") ?? [])].map((e) => [e.getAttribute("data-part"), e]));
    const bump = (from: number, to: number) => Math.sin(clamp((t - from) / (to - from)) * Math.PI);
    el.top?.setAttribute("transform", `translate(320 120) scale(${1 - 0.07 * bump(0.12, 0.34)}) translate(-320 -120)`);
    el.low?.setAttribute("transform", `translate(320 190) scale(${1 - 0.1 * bump(0.43, 0.75)}) translate(-320 -190)`);
    el.sa?.setAttribute("r", String(13 + 10 * bump(0, 0.14)));
    el.av?.setAttribute("r", String(11 + 9 * bump(0.28, 0.44)));
    const draw = (name: string, from: number, to: number) => {
      const p = clamp((t - from) / (to - from));
      el[name]?.setAttribute("stroke-dashoffset", String(1 - p));
      el[name]?.setAttribute("opacity", t > to + 0.16 ? "0" : "1");
    };
    draw("atria", 0.08, 0.28);
    draw("down", 0.4, 0.52);
    el.mark?.setAttribute("transform", `translate(${40 + t * 560} ${356 - wave(t)})`);
  });
  const go = (n: number) => {
    time.current = n;
    setAlone(false);
    setAt(n);
    setPart(PARTS.findLastIndex((p) => p.from <= n));
  };
  return (
    <Board
      label="The heart's electrical signal during one beat, and the line it draws on an ECG"
      says={PARTS[part].says}
      view="30 16 580 372"
      controls={
        alone ? <Press onClick={() => go(time.current)}>Stop it and look</Press> : (
          <>
            <Slider label="One beat" low="Start" high="End" value={at} max={0.99} step={0.005} says={PARTS[part].says} onChange={go} />
            <Press onClick={() => setAlone(true)}>Play</Press>
          </>
        )
      }
    >
      <g ref={art}>
      <g data-part="low">
        <path d="M196 158H444C462 214 400 270 326 302C250 268 178 220 196 158Z" fill="#e8444a" {...LINE} />
        <path d="M320 160V262" {...LINE} />
      </g>
      <g data-part="top">
        <path d="M200 146C176 70 236 28 312 56V146ZM328 146V56C404 28 464 70 440 146Z" fill="#ff8d87" {...LINE} />
      </g>
      <g fill="none" stroke={PLAQUE} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round">
        <path data-part="atria" pathLength="1" strokeDasharray="1" d="M238 82C270 62 380 58 410 92M238 82C262 100 290 122 318 150" />
        <path data-part="down" pathLength="1" strokeDasharray="1" d="M318 150V206L322 262C360 250 406 220 418 186M320 206L318 262C280 250 234 220 222 186" />
      </g>
      <circle data-part="sa" cx="238" cy="82" r="13" fill="#ffe14d" {...LINE} />
      <circle data-part="av" cx="318" cy="150" r="11" fill="#ffe14d" {...LINE} />
      <path d={TRACE} fill="none" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
      <g data-part="mark"><circle r="11" fill={WINE} stroke="#fff" strokeWidth="4" /></g>
      </g>
    </Board>
  );
}
