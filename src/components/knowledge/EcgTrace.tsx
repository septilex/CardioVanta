"use client";

import { useId, useState } from "react";
import type { EcgCaption, EcgTraceContent } from "../../content/knowledge/types";
import { Callout } from "./Callout";
import { Passage } from "./Passage";
import { SegmentedControl } from "./SegmentedControl";
import { BASELINE, MEASURE_X, MM, beat, type Slope } from "./ecg";

const SLOPES = [
  { value: "up", label: "Upsloping" },
  { value: "flat", label: "Flat" },
  { value: "down", label: "Downsloping" },
] as const;

function captionFor(mm: number, slope: Slope): EcgCaption {
  if (mm === 0) return "none";
  if (mm < 1) return "small";
  if (slope === "up") return mm > 1.5 ? "upDeep" : "up";
  return slope;
}

/** One heartbeat whose ST segment follows the controls, on a millimetre grid. */
export function EcgTrace({ content }: { content: EcgTraceContent }) {
  const sliderId = useId();
  const gridId = useId();
  const [mm, setMm] = useState(1.8);
  const [slope, setSlope] = useState<Slope>("flat");
  const { path, j, measureY } = beat(mm, slope);
  const caption = content.captions[captionFor(mm, slope)];
  const value = mm.toFixed(1);
  const slopeName = SLOPES.find((s) => s.value === slope)!.label.toLowerCase();
  return (
    <>
      <figure className="kc-figure">
        <svg viewBox="0 0 434 322" role="img" aria-label={`One heartbeat with the ST segment ${value} millimetres below the baseline, ${slopeName}.`} className="kc-ecg">
          <defs>
            <pattern id={`${gridId}s`} width={MM} height={MM} patternUnits="userSpaceOnUse">
              <path d={`M${MM} 0H0V${MM}`} className="kc-grid-minor" />
            </pattern>
            <pattern id={`${gridId}l`} width={MM * 5} height={MM * 5} patternUnits="userSpaceOnUse">
              <rect width={MM * 5} height={MM * 5} fill={`url(#${gridId}s)`} />
              <path d={`M${MM * 5} 0H0V${MM * 5}`} className="kc-grid-major" />
            </pattern>
          </defs>
          <rect width="434" height="322" fill={`url(#${gridId}l)`} />
          <path d={`M0 ${BASELINE}H434`} className="kc-baseline" />
          <path d={path} className="kc-trace" />
          {mm > 0 && <path d={`M${MEASURE_X} ${BASELINE}V${measureY}`} className="kc-drop" />}
          <path d={`M${j.x} ${j.y + 6}V264`} className="kc-leader" />
          <circle cx={j.x} cy={j.y} r="5" className="kc-jpoint" />
          <text x="426" y={BASELINE - 8} textAnchor="end">Baseline</text>
          <text x="64" y={BASELINE - 32} textAnchor="middle">P</text>
          <text x="138" y="30">QRS</text>
          <text x="286" y={BASELINE - 54} textAnchor="middle">T</text>
          <text x={j.x} y="282" textAnchor="middle">J point</text>
          <text x={MEASURE_X + 10} y="282" className="kc-drop-label">ST drop: {value} mm</text>
        </svg>
        <figcaption>Simplified illustration, not a real trace. Each small square is 1 mm.</figcaption>
      </figure>
      <div className="kc-widget-controls">
        <div className="kc-control">
          <label htmlFor={sliderId} className="kc-control-label">ST depression: <output>{value} mm</output></label>
          <input
            id={sliderId}
            type="range"
            min={0}
            max={4}
            step={0.1}
            value={mm}
            aria-valuetext={`${value} millimetres`}
            onChange={(e) => setMm(Number(e.target.value))}
          />
          <Passage content={content.rangeNote} className="kc-fine" />
        </div>
        <SegmentedControl label="ST slope" options={SLOPES} value={slope} onChange={setSlope} />
        <Callout title={caption.title.replace("{mm}", value)}><Passage content={caption} /></Callout>
      </div>
    </>
  );
}
