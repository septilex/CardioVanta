"use client";

import { useState } from "react";
import type { PerfusionImage, PerfusionMapContent, PerfusionResult } from "../../content/knowledge/types";
import { Callout } from "./Callout";
import { Passage } from "./Passage";
import { SegmentedControl } from "./SegmentedControl";
import { SEGMENTS } from "./bullseye";

const RESULTS = [
  { value: "normal", label: "Normal" },
  { value: "reversible", label: "Reversible defect" },
  { value: "fixed", label: "Fixed defect" },
] as const;
const IMAGES = [
  { value: "stress", label: "After stress" },
  { value: "rest", label: "At rest" },
] as const;

/** The 17-segment map of the left ventricle: which areas are dark for each result, after stress and at rest. */
export function PerfusionMap({ content }: { content: PerfusionMapContent }) {
  const [result, setResult] = useState<PerfusionResult>("reversible");
  const [image, setImage] = useState<PerfusionImage>("stress");
  const dark = result === "fixed" || (result === "reversible" && image === "stress");
  const caption = content.captions[result][image];
  return (
    <>
      <figure className="kc-figure">
        <svg viewBox="-70 -24 460 368" role="img" aria-label={`Map of the left ventricle. ${dark ? "Part of the front wall, the septum and the tip are dark." : "All areas have the same even colour."}`}>
          {SEGMENTS.map((s) => (
            <path key={s.id} d={s.path} className={dark && s.defect ? "kc-seg-dark" : "kc-seg-lit"} data-shade={s.shade} />
          ))}
          <text x="160" y="-6" textAnchor="middle">Front wall</text>
          <text x="160" y="336" textAnchor="middle">Bottom wall</text>
          <text x="-8" y="165" textAnchor="end">Septum</text>
          <text x="328" y="165">Side</text>
        </svg>
        <p className="kc-legend"><span>Little blood</span><i aria-hidden="true" /><span>Plenty</span></p>
        <figcaption>Simplified illustration, not a real scan</figcaption>
      </figure>
      <div className="kc-widget-controls">
        <SegmentedControl label="Result" options={RESULTS} value={result} onChange={setResult} />
        <SegmentedControl label="Image taken" options={IMAGES} value={image} onChange={setImage} variant="switch" />
        <Callout title={caption.title}><Passage content={caption} /></Callout>
      </div>
    </>
  );
}
