"use client";

import { useRef, useState } from "react";
import { Board, INK, LINE, RED, Slider, useFrames, type DrawingProps } from "./kit";

const START: Record<string, [number, number]> = { normal: [115, 75], high: [155, 98], low: [88, 56], top: [118, 76], bottom: [118, 76] };
const ARROWS = Array.from({ length: 8 }, (_, i) => i * 45);

/** The two numbers of a blood pressure reading, and the push on the wall of an artery that they stand for. */
export default function Pressure({ kind }: DrawingProps) {
  const [[top, bottom], set] = useState(START[kind] ?? START.normal);
  const ring = useRef<SVGGElement>(null);
  const arrows = useRef<SVGGElement>(null);
  const high = top >= 120 || bottom >= 80;
  useFrames((dt, time) => {
    const beat = dt ? Math.max(0, Math.sin(time * 6.2)) ** 2 : 1;
    const push = (bottom + (top - bottom) * beat - 40) / 160;
    ring.current?.setAttribute("transform", `translate(160 180) scale(${(0.86 + push * 0.26).toFixed(3)})`);
    [...(arrows.current?.children ?? [])].forEach((a, i) => a.setAttribute("transform", `rotate(${ARROWS[i]}) scale(${(0.45 + push * 0.95).toFixed(3)})`));
  });
  const says = kind === "top" ? "The top number: the push while the heart squeezes." : kind === "bottom" ? "The bottom number: the push between two beats." : high ? "Higher than a normal reading: the blood pushes too hard on the walls." : kind === "low" ? "Low is normal for some people. It is a problem when it makes someone dizzy or faint." : "A normal reading: less than 120 at the top and less than 80 at the bottom.";
  return (
    <Board
      label="An artery cut across, with the blood pushing on its wall, and the two numbers of the reading"
      says={says}
      view="10 20 620 320"
      controls={
        <>
          <Slider label="Top" low="80" high="190" min={80} max={190} step={1} value={top} onChange={(n) => set([n, Math.min(bottom, n - 20)])} />
          <Slider label="Bottom" low="45" high="120" min={45} max={120} step={1} value={bottom} onChange={(n) => set([Math.max(top, n + 20), n])} />
        </>
      }
    >
      <g ref={ring}>
        <circle r="128" fill="#f0645f" {...LINE} />
        <circle r="98" fill="#ffe4df" {...LINE} />
        <g ref={arrows}>{ARROWS.map((a) => <path key={a} d="M22 0H70M54 -14L72 0L54 14" fill="none" stroke={RED} strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />)}</g>
      </g>
      <text x="460" y="164" textAnchor="middle" className="sk-number" opacity={kind === "bottom" ? 0.35 : 1}>{top}</text>
      <path d="M368 188H552" stroke={INK} strokeWidth="9" strokeLinecap="round" />
      <text x="460" y="306" textAnchor="middle" className="sk-number" opacity={kind === "top" ? 0.35 : 1}>{bottom}</text>
    </Board>
  );
}
