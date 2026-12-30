"use client";

import { useMemo, useRef, useState } from "react";
import { BLUE, Board, Cells, Chips, INK, LINE, PLAQUE, Press, RED, Slider, WINE, clamp, placeCells, share, useFrames, type DrawingProps } from "./kit";

const COUNT = 26;
const MIDDLE = 320;
const ROOM = 74; // half the width of the open artery
const hill = (x: number, wide: number) => Math.exp(-(((x - MIDDLE) / wide) ** 2));
const XS = Array.from({ length: 45 }, (_, i) => -20 + i * 15.5);
const START: Record<string, { fill?: number; open?: number }> = { healthy: { fill: 0 }, plaque: { fill: 0.45 }, clot: { fill: 0.7 }, balloon: { fill: 0.8 }, stent: { fill: 0.8, open: 1 }, bypass: { fill: 1 }, bulge: { fill: 0 }, ldl: { fill: 0.15 }, dye: { fill: 0.7 }, sugar: { fill: 0 }, smoke: { fill: 0 } };

/** An artery cut open along its length, with blood running through it. */
export default function Artery({ kind }: DrawingProps) {
  const [fill, setFill] = useState(START[kind]?.fill ?? 0.4); // plaque; the bulge, sugar and smoke use it for their own slider
  const [open, setOpen] = useState(START[kind]?.open ?? 0); // the balloon
  const [clot, setClot] = useState(false);
  const [joined, setJoined] = useState(false);
  const [dyed, setDyed] = useState(false);
  const [stent, setStent] = useState(kind === "stent");
  const cells = useRef<SVGGElement>(null);
  const bits = useRef<SVGGElement>(null);
  const run = useRef(Array.from({ length: COUNT }, (_, i) => (i + share(i, 12.9)) / COUNT));
  const flowing = useRef(1);

  const bulging = kind === "bulge";
  const balloon = kind === "balloon" || kind === "stent";
  const bypass = kind === "bypass";
  const plaque = bulging || kind === "sugar" ? 0 : kind === "smoke" ? fill * 0.55 : balloon ? fill * (1 - open * 0.82) : fill;
  const bulge = bulging ? fill : 0;
  const y = bypass ? 270 : 200;
  const blocked = clot || plaque > 0.96;
  const half = (x: number) => ROOM * (1 - clamp(plaque, 0, 0.98) * hill(x, 105)) + bulge * 78 * hill(x, 120);
  const shape = useMemo(() => {
    const side = (s: 1 | -1, off: (x: number) => number) => XS.map((x) => `${x.toFixed(0)} ${(y + s * off(x)).toFixed(1)}`);
    const band = (off: (x: number) => number) => `M${side(-1, off).join("L")}L${side(1, off).reverse().join("L")}Z`;
    const wall = (x: number) => ROOM + bulge * 78 * hill(x, 120);
    return { outside: band((x) => wall(x) + 24 - bulge * 15 * hill(x, 120)), inside: band(wall), room: band((x) => ROOM * (1 - clamp(plaque, 0, 0.98) * hill(x, 105)) + bulge * 78 * hill(x, 120)) };
  }, [plaque, bulge, y]);

  useFrames((dt, time) => {
    const want = blocked ? 0 : 1 - plaque * 0.62;
    flowing.current += (want - flowing.current) * Math.min(1, dt ? dt * 5 : 1);
    const beat = 0.75 + 0.6 * Math.max(0, Math.sin(time * 6.2));
    placeCells(cells.current, (i) => {
      const around = bypass && i % 2 === 0;
      const speed = around ? (joined ? 1 : 0) : flowing.current;
      run.current[i] = (run.current[i] + dt * 0.19 * speed * beat * (0.8 + share(i, 61) * 0.4)) % 1;
      const t = run.current[i];
      const lane = share(i, 78.2) * 1.7 - 0.85;
      if (around) {
        const u = 1 - t;
        // Up from the artery, over the blockage and back in.
        return joined ? { x: u ** 3 * 90 + 3 * u * u * t * 130 + 3 * u * t * t * 510 + t ** 3 * 550, y: u ** 3 * 250 + 3 * u * u * t * -20 + 3 * u * t * t * -20 + t ** 3 * 250 + lane * 9 } : { x: 0, y: 0, size: 0 };
      }
      const x = -20 + t * 680;
      const here = half(x);
      const past = blocked && x > MIDDLE - 40;
      return { x, y: y + lane * Math.max(0, here - 13), size: past || here < 9 ? 0 : clamp(here / 34, 0.45, 1), color: RED };
    });
    placeCells(bits.current, (i) => {
      const t = (share(i, 33.1) + time * 0.05) % 1;
      const shown = kind === "sugar" ? i < fill * 22 : kind === "smoke" ? i < fill * 22 : false;
      return { x: t * 640, y: y + (share(i, 7.7) * 1.7 - 0.85) * (half(t * 640) - 12), size: shown ? 1 : 0, color: kind === "sugar" ? "#fff" : "#4b4347" };
    });
  });

  let says = "";
  let controls = null;
  const room = blocked ? "Blocked: no blood gets through." : plaque < 0.12 ? "Wide open: blood runs freely." : plaque < 0.55 ? "There is less room, so less blood gets through." : "Very narrow: only a little blood gets through.";
  if (bulging) {
    says = fill < 0.15 ? "A strong wall keeps its shape." : fill < 0.75 ? "The weak wall bulges out like a balloon. That is an aneurysm." : "If it grows large, it can tear the wall or burst.";
    controls = <Slider label="Weaken the wall" low="Strong" high="Weak" value={fill} says={says} onChange={setFill} />;
  } else if (kind === "sugar") {
    says = fill < 0.3 ? "A normal amount of sugar in the blood." : "Too much sugar. Over time it damages the wall of the vessel.";
    controls = <Slider label="Sugar in the blood" low="Normal" high="High" value={fill} says={says} onChange={setFill} />;
  } else if (kind === "smoke") {
    says = fill < 0.1 ? "A healthy vessel." : "Smoke damages the wall. It gets thicker, and the way through gets narrower.";
    controls = <Slider label="Smoking" low="None" high="Much" value={fill} says={says} onChange={setFill} />;
  } else if (balloon) {
    says = open < 0.1 ? "Plaque leaves little room for blood." : open < 0.9 ? "The balloon pushes the plaque flat against the wall." : stent ? "The mesh tube, a stent, helps to keep the artery open." : "Open again. Now a stent can hold it open.";
    controls = (
      <>
        <Slider label="Inflate the balloon" low="Flat" high="Full" value={open} says={says} onChange={(n) => { setOpen(n); if (n < 0.9) setStent(false); }} />
        <Press pressed={stent} onClick={() => { setStent(!stent); setOpen(1); }}>{stent ? "Take out the stent" : "Put in a stent"}</Press>
      </>
    );
  } else if (bypass) {
    says = joined ? "Blood goes around the blockage through the new vessel." : "The artery is blocked. The muscle after it gets no blood.";
    controls = <Press pressed={joined} onClick={() => setJoined(!joined)}>{joined ? "Take it away" : "Attach a new vessel"}</Press>;
  } else if (kind === "ldl") {
    says = fill > 0.4 ? "A high LDL level leads to a buildup of plaque." : "Little LDL, and little plaque.";
    controls = <Slider label="LDL cholesterol over the years" low="Low" high="High" value={fill} max={0.9} says={says} onChange={setFill} />;
  } else if (kind === "dye") {
    says = dyed ? "On the x-ray the dye shows where the blood flows, and where the artery is narrow." : "Without dye, the x-ray hardly shows the artery.";
    controls = <Press pressed={dyed} onClick={() => setDyed(!dyed)}>{dyed ? "Take the dye out" : "Add the dye"}</Press>;
  } else if (kind === "clot") {
    says = clot ? "The plaque broke open and a clot formed on it. No blood gets through." : "Plaque sits in the wall. Press to see what happens when it breaks open.";
    controls = <Press pressed={clot} onClick={() => setClot(!clot)}>{clot ? "Clear the clot" : "Break the plaque"}</Press>;
  } else {
    says = room;
    controls = (
      <>
        <Slider label="Plaque" low="None" high="Full" value={fill} says={room} onChange={setFill} />
        <Chips label="Examples" value={fill === 0 ? "none" : fill === 1 ? "full" : ""} onChange={(v) => setFill(v === "none" ? 0 : 1)} all={[["none", "Healthy"], ["full", "Blocked"]]} />
      </>
    );
  }
  const reach = half(MIDDLE);
  if (kind === "dye")
    return (
      <Board label="An x-ray picture of an artery" says={says} controls={controls}>
        <rect x="20" y="24" width="600" height="352" rx="26" fill="#30363d" {...LINE} />
        <path d="M60 70Q320 20 580 70M60 330Q320 380 580 330" fill="none" stroke="#59626c" strokeWidth="26" strokeLinecap="round" />
        <clipPath id="sk-xray"><rect x="23" y="27" width="594" height="346" rx="23" /></clipPath>
        <g clipPath="url(#sk-xray)">
          <path d={shape.inside} fill="#3b424a" />
          <path d={shape.room} fill={dyed ? "#f4f7fa" : "#434b54"} className="sk-dye" />
        </g>
      </Board>
    );
  return (
    <Board view={bypass ? "0 0 640 384" : bulging ? "20 20 600 360" : "40 76 560 248"} label="An artery cut open along its length, with blood cells running through it" says={says} controls={controls}>
      {bypass && joined && (
        <>
          <path d="M90 250C130 -20 510 -20 550 250" fill="none" stroke={INK} strokeWidth="62" />
          <path d="M90 250C130 -20 510 -20 550 250" fill="none" stroke="#f58b86" strokeWidth="52" />
          <path d="M90 250C130 -20 510 -20 550 250" fill="none" stroke="#ffd9d3" strokeWidth="34" />
        </>
      )}
      <path d={shape.outside} fill="#f0645f" {...LINE} />
      <path d={shape.inside} fill={plaque > 0.01 ? PLAQUE : "#ffd9d3"} {...LINE} strokeWidth={3} />
      <path d={shape.room} fill="#ffe4df" stroke={plaque > 0.01 ? INK : "none"} strokeWidth="3" />
      {bypass && joined && <path d="M60 210h60M520 210h60" stroke="#ffe4df" strokeWidth="34" />}
      <Cells count={22} group={bits} size={6} />
      <Cells count={COUNT} group={cells} />
      {clot && <path d={`M262 ${y - 22}q10 -26 34 -18q22 -18 44 0q30 -4 32 22q12 24 -16 34q-22 18 -46 4q-32 6 -38 -14q-16 -10 -10 -28z`} fill={WINE} {...LINE} />}
      {balloon && open > 0.02 && !stent && (
        <>
          <path d={`M-10 ${y}H440`} {...LINE} strokeWidth={7} />
          <rect x="225" y={y - (reach - 5) * open} width="190" height={Math.max(8, (reach - 5) * 2 * open)} rx={Math.min(60, (reach - 5) * open)} fill="#cfe8ff" {...LINE} opacity=".92" />
        </>
      )}
      {stent && [0, 1].map((n) => <path key={n} d={`M215 ${y + (n ? 1 : -1) * (reach - 4)}${Array.from({ length: 7 }, (_, i) => `L${230 + i * 30} ${y + (i % 2 === n ? 1 : -1) * (reach - 6)}`).join("")}`} fill="none" stroke={BLUE} strokeWidth="5" strokeLinejoin="round" />)}
    </Board>
  );
}
