"use client";

import { useRef, useState } from "react";
import { BLUE, Board, Cells, INK, LINE, Press, Slider, placeCells, share, useFrames, type DrawingProps } from "./kit";

const HEART = "M320 96C290 40 190 44 168 122C142 214 226 312 352 384C442 326 500 214 470 126C444 48 350 40 320 96Z";
const FEED = "M330 100C352 150 340 190 362 232C378 268 372 306 366 342";

/** The heart muscle and the artery that feeds it: what happens while the artery is blocked. */
export default function Muscle({ kind }: DrawingProps) {
  const [blocked, setBlocked] = useState(kind !== "fed");
  const [time, setTime] = useState(kind === "fed" ? 0 : 0.45);
  const cells = useRef<SVGGElement>(null);
  const dots = useRef<SVGGElement>(null);
  const line = useRef<SVGPathElement>(null);
  const beat = useRef<SVGGElement>(null);
  const troponin = kind === "troponin";
  const hurt = time * 150;

  useFrames((dt, now) => {
    const path = line.current;
    const long = path?.getTotalLength?.() ?? 0;
    if (long) placeCells(cells.current, (i) => {
      const t = (i / 12 + now * 0.22) % 1;
      const p = path!.getPointAtLength((blocked ? t * 0.26 : t) * long);
      return { x: p.x, y: p.y, size: blocked && t > 0.9 ? 0.4 : 0.8 };
    });
    beat.current?.setAttribute("transform", `translate(320 210) scale(${1 + 0.018 * Math.max(0, Math.sin(now * 6.2))}) translate(-320 -210)`);
    [...(dots.current?.children ?? [])].forEach((dot, i) => {
      const t = (now * 0.13 + share(i, 3.7)) % 1;
      dot.setAttribute("cx", String(390 + t * 190));
      dot.setAttribute("cy", String(290 - t * (40 + share(i, 8) * 170) + Math.sin(now * 2 + i) * 6));
      dot.setAttribute("r", troponin && i < time * 26 ? "7" : "0");
    });
  });
  const says = troponin
    ? time < 0.12 ? "Healthy muscle keeps its troponin inside." : "Damaged muscle cells leak troponin, the blue dots. A blood test finds it."
    : !blocked && time < 0.02 ? "Blood runs through the artery and feeds the muscle around it."
    : !blocked ? "The artery is open again. The sooner this happens, the more muscle is saved."
    : time < 0.12 ? "The artery has just been blocked." : "Without blood the muscle gets no oxygen. The longer it lasts, the more is damaged.";
  return (
    <Board
      label="The heart with the artery that feeds its front wall, and the muscle that depends on it"
      says={says}
      view="100 2 480 396"
      controls={
        <>
          <Slider label={troponin ? "Damage" : "Time without blood"} low={troponin ? "None" : "Short"} high={troponin ? "Much" : "Long"} value={time} says={says} onChange={(n) => { setTime(n); setBlocked(true); }} />
          {!troponin && <Press pressed={!blocked} onClick={() => setBlocked(!blocked)}>{blocked ? "Open the artery" : "Block the artery"}</Press>}
        </>
      }
    >
      <clipPath id="sk-muscle"><path d={HEART} /></clipPath>
      <g ref={beat}>
        <path d="M250 84C240 44 262 34 300 40M330 92C326 44 366 30 400 52" fill="none" stroke={INK} strokeWidth="44" strokeLinecap="round" />
        <path d="M250 84C240 44 262 34 300 40" fill="none" stroke={BLUE} strokeWidth="34" strokeLinecap="round" />
        <path d="M330 92C326 44 366 30 400 52" fill="none" stroke="#f0645f" strokeWidth="34" strokeLinecap="round" />
        <path d={HEART} fill="#d9333a" {...LINE} />
        <g clipPath="url(#sk-muscle)">
          <ellipse cx="380" cy="296" rx={hurt} ry={hurt * 0.95} fill="#6d5a78" />
          <ellipse cx="380" cy="296" rx={hurt * 0.55} ry={hurt * 0.5} fill="#43364d" />
        </g>
        <path d={HEART} fill="none" {...LINE} />
        <path d={FEED} fill="none" stroke={INK} strokeWidth="26" strokeLinecap="round" />
        <path ref={line} d={FEED} fill="none" stroke={blocked ? "#ffd9d3" : "#ff8d87"} strokeWidth="17" strokeLinecap="round" />
        <Cells count={12} group={cells} size={8} />
        {blocked && !troponin && <circle cx="345" cy="164" r="17" fill={INK} stroke="#fff" strokeWidth="4" />}
      </g>
      <g ref={dots} fill="#7fc4ff" stroke={INK} strokeWidth="2.5">{Array.from({ length: 26 }, (_, i) => <circle key={i} />)}</g>
    </Board>
  );
}
