"use client";

import { useRef, useState } from "react";
import { BLUE, Board, INK, LINE, RED, Slider, WINE, share, useFrames, type DrawingProps } from "./kit";

/** The left ventricle cut across: a ring of muscle that squeezes. Beside it, what one beat sends out. */
export default function Pump({ kind }: DrawingProps) {
  const [value, setValue] = useState(kind === "weak" || kind === "stretch" ? 0.3 : kind === "sac" || kind === "thick" ? 0.6 : 0.8);
  const inside = useRef<SVGCircleElement>(null);
  const wall = useRef<SVGCircleElement>(null);
  const tube = useRef<SVGRectElement>(null);
  const dots = useRef<SVGGElement>(null);
  const sent = useRef(0);

  const strength = kind === "weak" || kind === "stretch" || kind === "beat" ? value : 1;
  const thick = kind === "thick" ? 34 + value * 56 : 42;
  const fluid = kind === "sac" ? value : 0;
  const outer = 138 - fluid * 34 + (kind === "stretch" ? (1 - value) * 14 : 0);
  const full = Math.max(16, outer - thick);
  const squeeze = 0.12 + 0.36 * strength;
  const output = (full * full * (1 - (1 - squeeze) ** 2)) / 5400;

  useFrames((dt, time) => {
    const phase = dt ? Math.max(0, Math.sin(time * 5.2)) ** 1.5 : 0;
    inside.current?.setAttribute("r", (full * (1 - squeeze * phase)).toFixed(1));
    wall.current?.setAttribute("r", (outer * (1 - 0.06 * phase * strength)).toFixed(1));
    sent.current += (Math.min(1, output) * (dt ? 0.35 + 0.65 * phase : 1) - sent.current) * (dt ? 0.18 : 1);
    const tall = 250 * sent.current;
    tube.current?.setAttribute("y", (325 - tall).toFixed(1));
    tube.current?.setAttribute("height", tall.toFixed(1));
    [...(dots.current?.children ?? [])].forEach((dot, i) => {
      const t = (time * 0.25 + share(i, 4.4)) % 1;
      const turn = share(i, 9.1) * Math.PI * 2;
      const far = outer * (0.85 + t * 0.6);
      dot.setAttribute("cx", (220 + Math.cos(turn) * far).toFixed(1));
      dot.setAttribute("cy", (200 + Math.sin(turn) * far).toFixed(1));
      dot.setAttribute("r", kind === "stretch" && i < (1 - value) * 18 ? "7" : "0");
    });
  });

  const texts: Record<string, [string, string, string, string]> = {
    weak: ["Strength of the muscle", "Weak", "Strong", value < 0.5 ? "A weak squeeze sends out only a little blood." : "A strong squeeze sends out plenty of blood."],
    thick: ["Thickness of the wall", "Normal", "Thick", value < 0.35 ? "A normal wall leaves room for blood." : "The thick wall leaves less room inside, so each beat sends out less."],
    sac: ["Fluid in the sac", "None", "Much", value < 0.3 ? "The heart has room to fill." : "The fluid presses on the heart, so it can't fill well."],
    stretch: ["Strength of the muscle", "Weak", "Strong", value < 0.5 ? "The stretched wall releases BNP, the blue dots, into the blood." : "Little stretch, so little BNP."],
    beat: ["How hard it squeezes", "Gently", "Hard", "The muscle squeezes, and blood is pushed out."],
  };
  const [label, low, high, says] = texts[kind] ?? texts.beat;
  return (
    <Board label="The heart's main pumping room cut across, squeezing, with the blood it sends out" says={says} view="40 30 560 350" controls={<Slider label={label} low={low} high={high} value={value} says={says} onChange={setValue} />}>
      {fluid > 0.02 && <circle cx="220" cy="200" r="160" fill="#ffe27a" {...LINE} />}
      <circle ref={wall} cx="220" cy="200" r={outer} fill="#d9333a" {...LINE} />
      <circle cx="220" cy="200" r={(outer + full) / 2} fill="none" stroke={WINE} strokeWidth="4" strokeDasharray="22 16" opacity=".55" />
      <circle ref={inside} cx="220" cy="200" r={full} fill="#ffe4df" {...LINE} />
      <g ref={dots} fill={BLUE} stroke={INK} strokeWidth="2.5">
        {Array.from({ length: 18 }, (_, i) => <circle key={i} />)}
      </g>
      <text x="220" y="206" textAnchor="middle" className="sk-word">Blood</text>
      <rect x="470" y="60" width="86" height="275" rx="26" fill="#fff" {...LINE} />
      <clipPath id="sk-glass"><rect x="473" y="63" width="80" height="269" rx="23" /></clipPath>
      <rect ref={tube} x="470" y="200" width="86" height="135" fill={RED} clipPath="url(#sk-glass)" />
      <rect x="470" y="60" width="86" height="275" rx="26" fill="none" {...LINE} />
      <text x="513" y="370" textAnchor="middle" className="sk-word">Sent out</text>
      <path d="M392 200H440M424 182L442 200L424 218" fill="none" {...LINE} strokeWidth={7} />
    </Board>
  );
}
