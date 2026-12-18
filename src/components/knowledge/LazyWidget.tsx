"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { WidgetContent } from "../../content/knowledge/types";
import { Passage } from "./Passage";

const PerfusionMap = dynamic(() => import("./PerfusionMap").then((m) => m.PerfusionMap), { ssr: false });
const EcgTrace = dynamic(() => import("./EcgTrace").then((m) => m.EcgTrace), { ssr: false });
const SampleResults = dynamic(() => import("./SampleResults").then((m) => m.SampleResults), { ssr: false });

function Widget({ content }: { content: WidgetContent }) {
  if (content.kind === "perfusion-map") return <PerfusionMap content={content} />;
  if (content.kind === "ecg-trace") return <EcgTrace content={content} />;
  return <SampleResults content={content} />;
}

/** A topic's interactive part. Its code loads when the card comes close to the screen; the space is held until then. */
export function LazyWidget({ content }: { content: WidgetContent }) {
  const ref = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { rootMargin: "200px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [near]);
  return (
    <section ref={ref} className="kc-card kc-widget" data-kind={content.kind} aria-labelledby="try-it">
      <div className="kc-widget-head">
        <h2 id="try-it">{content.heading}</h2>
        <Passage content={content.intro} />
      </div>
      {near && <Widget content={content} />}
    </section>
  );
}
