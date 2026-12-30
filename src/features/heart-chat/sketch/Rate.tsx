"use client";

import { useRef, useState } from "react";
import { Board, INK, LINE, RED, Slider, clamp, useFrames, type DrawingProps } from "./kit";

const LOW = 40;
const HIGH = 180;
const place = (rate: number) => 60 + clamp((rate - LOW) / (HIGH - LOW)) * 520;

/** Tap a rhythm and see how fast it is: a pulse at rest, or the pushes of CPR. "effort": the heart keeps up with the body. */
export default function Rate({ kind }: DrawingProps) {
  const cpr = kind === "cpr";
  const effort = kind === "effort";
  const [taps, setTaps] = useState<number[]>([]);
  const [work, setWork] = useState(0.5);
  const heart = useRef<SVGGElement>(null);
  const runner = useRef<SVGGElement>(null);
  const hit = useRef(0);
  const turn = useRef(0);
  const band = cpr ? [100, 120] : [60, 100];
  const rate = taps.length > 2 ? Math.round((60_000 * (taps.length - 1)) / (taps.at(-1)! - taps[0])) : null;

  useFrames((dt, time) => {
    turn.current += dt * (effort ? 5.5 + work * 10 : 0);
    const size = effort ? 1 + 0.12 * Math.max(0, Math.sin(turn.current)) ** 2 : 1 - 0.16 * Math.exp(-(time - hit.current) * 9) * (hit.current ? 1 : 0);
    heart.current?.setAttribute("transform", `translate(${effort ? 210 : 320} 168) scale(${size.toFixed(3)})`);
    const swing = effort ? Math.sin(turn.current * 0.9) * (18 + work * 30) : 0;
    [...(runner.current?.children ?? [])].forEach((limb, i) => limb.setAttribute("transform", `rotate(${(i % 2 ? -swing : swing).toFixed(1)} 470 ${i < 2 ? 205 : 140})`));
  });
  const tap = () => {
    const now = performance.now();
    hit.current = now / 1000;
    setTaps((all) => [...(all.length && now - all.at(-1)! < 2500 ? all : []), now].slice(-9));
  };
  const shape = <path d="M0 110C-150 12 -132 -106 -52 -106C-18 -106 0 -80 0 -58C0 -80 18 -106 52 -106C132 -106 150 12 0 110Z" fill={RED} {...LINE} />;
  if (effort) {
    const says = work < 0.2 ? "At rest the heart beats calmly." : work < 0.7 ? "The muscles need more oxygen, so the heart speeds up." : "Working hard: the heart beats fast to keep up.";
    return (
      <Board label="A person moving and a heart that beats faster the harder they work" says={says} view="50 40 540 310" controls={<Slider label="Effort" low="Rest" high="Run" value={work} says={says} onChange={setWork} />}>
        <g ref={heart}>{shape}</g>
        <path d="M400 316H545" {...LINE} />
        <circle cx="470" cy="88" r="27" fill="#fff" {...LINE} />
        <path d="M470 122V212" stroke={INK} strokeWidth="22" strokeLinecap="round" />
        <g ref={runner} stroke={INK} strokeWidth="16" strokeLinecap="round">
          <path d="M470 212V306" />
          <path d="M470 212V306" />
          <path d="M470 136V200" />
          <path d="M470 136V200" />
        </g>
      </Board>
    );
  }
  const good = rate !== null && rate >= band[0] && rate <= band[1];
  const says = rate === null
    ? cpr ? "Press the heart in the rhythm of CPR." : "Feel your pulse, and press the heart with every beat."
    : cpr ? <><b>{rate} a minute.</b> {good ? "That is the right speed." : rate < band[0] ? "Push faster." : "A little slower."}</>
    : <><b>{rate} beats a minute.</b> At rest, 60 to 100 is normal.</>;
  return (
    <Board label={`A scale from ${LOW} to ${HIGH} with the range from ${band[0]} to ${band[1]} marked`} says={says} view="40 40 560 340" controls={<button type="button" className="sk-press" onPointerDown={tap} onClick={(e) => e.detail === 0 && tap() /* pressed with the keyboard: a pointer has been counted already */}>{cpr ? "Push" : "Tap each beat"}</button>}>
      <g className="sk-tap" onPointerDown={tap}><g ref={heart} transform="translate(320 168)">{shape}<text y="6" textAnchor="middle" className="sk-word" fill="#fff">{cpr ? "Push" : "Tap"}</text></g></g>
      <rect x="60" y="308" width="520" height="24" rx="12" fill="#fff" {...LINE} />
      <rect x={place(band[0])} y="308" width={place(band[1]) - place(band[0])} height="24" fill="#3fae5a" {...LINE} />
      <text x={place(band[0])} y="360" textAnchor="middle" className="sk-word">{band[0]}</text>
      <text x={place(band[1])} y="360" textAnchor="middle" className="sk-word">{band[1]}</text>
      {rate !== null && <path className="sk-slide" style={{ transform: `translateX(${place(rate)}px)` }} d="M0 304L-15 278H15Z" fill={INK} />}
    </Board>
  );
}
