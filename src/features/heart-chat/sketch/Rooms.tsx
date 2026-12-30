"use client";

import { useEffect, useRef, useState } from "react";
import { BLUE, Board, Cells, INK, LINE, Press, RED, Slider, placeCells, share, useFrames, type DrawingProps } from "./kit";

/** The way of the blood, drawn as one line: up from the body, through the right side to the lungs, back through the left side. */
const WAY = "M320 392 H80 V120 Q80 96 110 96 H190 Q236 96 236 136 V262 Q236 300 196 300 H168 Q148 300 148 270 V52 Q148 28 176 28 H464 Q492 28 492 52 V66 Q492 96 460 96 H444 Q404 96 404 136 V262 Q404 300 444 300 H470 Q530 300 530 340 V372 Q530 392 510 392 H320";
/** Where each place lies on that line (0 to 1), its name, and what happens there. */
const STOPS = [
  { at: 0.02, id: "body", name: "The body", says: "Your body has used the oxygen. The blood goes back to the heart." },
  { at: 0.318, id: "right-atrium", name: "Right atrium", says: "Oxygen-poor blood from the body arrives here." },
  { at: 0.398, id: "right-ventricle", name: "Right ventricle", says: "This room pumps it to the lungs." },
  { at: 0.655, id: "lungs", name: "The lungs", says: "Here the blood picks up new oxygen." },
  { at: 0.789, id: "left-atrium", name: "Left atrium", says: "Oxygen-rich blood returns from the lungs." },
  { at: 0.863, id: "left-ventricle", name: "Left ventricle", says: "The strongest room. It pumps blood to the whole body." },
  { at: 0.945, id: "aorta", name: "The aorta", says: "The main artery takes it to the rest of the body." },
] as const;
const LUNGS = 0.655;
const COUNT = 40;

/** Four rooms, two loops: the visitor takes one drop of blood around. */
export default function Rooms({ kind }: DrawingProps) {
  const first = STOPS.find((s) => s.id === kind)?.at ?? STOPS[1].at;
  const [drop, setDrop] = useState<number>(first);
  const [closed, setClosed] = useState(false);
  const [strength, setStrength] = useState(kind === "weak" ? 0.35 : 1);
  const line = useRef<SVGPathElement>(null);
  const cells = useRef<SVGGElement>(null);
  const big = useRef<SVGGElement>(null);
  const track = useRef<{ x: number; y: number }[]>([]);
  const run = useRef(Array.from({ length: COUNT }, (_, i) => i / COUNT));
  const hole = kind === "hole";
  const weak = kind === "weak";

  useEffect(() => {
    const path = line.current;
    if (!path?.getTotalLength) return;
    const long = path.getTotalLength();
    track.current = Array.from({ length: 401 }, (_, i) => path.getPointAtLength((i / 400) * long));
  }, []);
  const on = (t: number) => track.current[Math.round((((t % 1) + 1) % 1) * 400)] ?? { x: 0, y: 0 };
  useFrames((dt, time) => {
    if (!track.current.length) return;
    const beat = 0.5 + 1.3 * Math.max(0, Math.sin(time * 6.2)) ** 2;
    placeCells(cells.current, (i) => {
      if (hole && !closed && i % 7 === 0) {
        // Through the hole, from the left side to the right.
        const t = (time * 0.6 + share(i, 5)) % 1;
        return { x: 400 - t * 160, y: 222 + Math.sin(t * 9 + i) * 6, color: RED, size: 0.85 };
      }
      // A weak pump: the blood waits in front of the heart, so the cells crowd there.
      run.current[i] = (run.current[i] + dt * 0.055 * beat * strength) % 1;
      const crowd = weak ? (1 - strength) * 0.085 * Math.sin(run.current[i] * Math.PI * 2 * 1) : 0;
      const t = run.current[i] + crowd;
      const p = on(t);
      return { x: p.x + (share(i, 3) - 0.5) * 15, y: p.y + (share(i, 9) - 0.5) * 15, color: t % 1 < LUNGS ? BLUE : RED, size: 0.72 };
    });
    const p = on(drop);
    big.current?.setAttribute("transform", `translate(${p.x} ${p.y}) scale(${1 + 0.08 * Math.sin(time * 5)})`);
  });

  const here = STOPS.reduce((a, b) => (Math.abs(b.at - drop) < Math.abs(a.at - drop) ? b : a));
  const says = hole
    ? closed ? "The wall is whole again: the two sides stay apart." : "Through the hole, blood from the two sides can mix."
    : weak ? (strength < 0.6 ? "A weak pump moves the blood too slowly, so it backs up." : "A strong pump keeps the blood moving.") : <><b>{here.name}.</b> {here.says}</>;
  const room = (id: string, x: number, y: number, h: number, color: string) => {
    const lit = !hole && !weak && here.id === id;
    return (
      <g className="sk-tap" onClick={() => setDrop(STOPS.find((s) => s.id === id)!.at)}>
        <rect x={x} y={y} width="132" height={h} rx="26" fill={lit ? "#fff" : color} {...LINE} strokeWidth={lit ? 8 : 5} />
      </g>
    );
  };
  return (
    <Board
      label="The four rooms of the heart, the lungs above and the body below, with blood going around"
      says={says}
      view="50 -4 510 424"
      controls={
        hole ? <Press pressed={closed} onClick={() => setClosed(!closed)}>{closed ? "Open the hole" : "Close the hole"}</Press>
        : weak ? <Slider label="Strength of the pump" low="Weak" high="Strong" min={0.15} value={strength} onChange={setStrength} />
        : <Slider label="Move one drop of blood" low="In" high="Out" value={drop} max={0.96} step={0.005} says={here.name} onChange={setDrop} />
      }
    >
      <path ref={line} d={WAY} fill="none" stroke={INK} strokeWidth="38" strokeLinejoin="round" />
      <path d={WAY} fill="none" stroke="#fff" strokeWidth="28" strokeLinejoin="round" />
      <g className="sk-tap" onClick={() => setDrop(LUNGS)}>
        <path d="M312 6C262 -4 226 22 224 62Q224 78 240 74Q290 66 312 56ZM328 6C378 -4 414 22 416 62Q416 78 400 74Q350 66 328 56Z" fill={here.id === "lungs" && !hole && !weak ? "#fff" : "#ffc2cd"} {...LINE} />
        <text x="320" y="92" textAnchor="middle" className="sk-word">Lungs</text>
      </g>
      {room("right-atrium", 176, 104, 84, "#a9cbff")}
      {room("right-ventricle", 176, 196, 134, "#a9cbff")}
      {room("left-atrium", 332, 104, 84, "#ff9d98")}
      {room("left-ventricle", 332, 196, 134, "#ff9d98")}
      {hole && <rect x="296" y="204" width="48" height="36" fill={closed ? INK : "#ffe4df"} rx="6" />}
      <text x="320" y="370" textAnchor="middle" className="sk-word">Body</text>
      <Cells count={COUNT} group={cells} size={10} />
      {([["Right", "atrium", 242, 143], ["Right", "ventricle", 242, 258], ["Left", "atrium", 398, 143], ["Left", "ventricle", 398, 258]] as const).map(([side, name, x, y]) => (
        <text key={side + name} x={x} y={y} textAnchor="middle" className="sk-word sk-over">
          {side}
          <tspan x={x} dy="21">
            {name}
          </tspan>
        </text>
      ))}
      {!hole && !weak && (
        <g ref={big}>
          <path d="M0 -26C14 -8 20 0 20 10A20 20 0 0 1 -20 10C-20 0 -14 -8 0 -26Z" fill={drop < LUNGS ? BLUE : RED} {...LINE} />
          <circle cx="-6" cy="10" r="5" fill="#fff" />
        </g>
      )}
    </Board>
  );
}
