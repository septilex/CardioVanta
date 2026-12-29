"use client";

import { Camera } from "lucide-react";
import dynamic from "next/dynamic";
import localFont from "next/font/local";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { measure, type Pulse } from "../../lib/pulse/camera";
import { FACE, FOREHEAD } from "../../lib/pulse/look";
import type { ViewerLayer } from "../../lib/explorer/types";
import type { CanonicalViewportProps } from "../explorer/unified/CanonicalViewport";

const headingSerif = localFont({
  src: [{ path: "../../../public/fonts/SourceSerif4-Bold.woff2", weight: "700", style: "normal" }],
  variable: "--ux-font-heading",
});

const Viewport = dynamic<CanonicalViewportProps>(() => import("../explorer/unified/CanonicalViewport"), {
  ssr: false,
  loading: () => (
    <div className="ux-viewport" data-viewer-state="loading">
      <div className="ux-overlay" role="status">
        <p>Loading the 3D viewer…</p>
      </div>
    </div>
  ),
});

const LAYERS: Record<ViewerLayer, boolean> = { fat: true, coronary: true, conduction: false, pericardium: false };
const REDUCED = "(prefers-reduced-motion: reduce)";
function subscribeReduced(listener: () => void) {
  const q = window.matchMedia?.(REDUCED);
  q?.addEventListener("change", listener);
  return () => q?.removeEventListener("change", listener);
}

const AGAIN = {
  dark: "It is too dark. Turn on a light in front of you.",
  bright: "It is too bright. Move away from the strong light.",
  moved: "You moved. Sit still and it starts again.",
  unclear: "No clear pulse yet. Sit still and it tries again.",
};
const FAILED: Record<Extract<Pulse, { step: "failed" }>["why"], string> = {
  unclear: "No clear pulse was found, so there is no number. Try facing a window or a lamp, with your forehead free.",
  lamp: "The light in the room is flickering, so the pulse cannot be read. Try daylight or another lamp.",
  blocked: "The camera is not allowed. Allow it for this page in your browser, then try again.",
  "no-camera": "No camera was found.",
  busy: "The camera could not be opened. Another program may be using it.",
  stopped: "The camera was closed before the reading was finished.",
  server: "The server did not answer, so there is no number. Please try again.",
  slow: "The camera sends too few pictures a second. More light may help.",
};
const OPEN = ["opening", "ready", "reading", "working"];

const box = ([left, top, right, bottom]: readonly number[]) => ({ x: left * 100, y: top * 100, width: (right - left) * 100, height: (bottom - top) * 100 });

export function PulseReader() {
  const reducedMotion = useSyncExternalStore(subscribeReduced, () => !!window.matchMedia?.(REDUCED).matches, () => false);
  const [now, setNow] = useState<Pulse>({ step: "idle" });
  const video = useRef<HTMLVideoElement>(null);
  const stop = useRef<(() => void) | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  // The camera closes when the visitor leaves the page.
  useEffect(() => () => stop.current?.(), []);
  const start = () => {
    stop.current?.();
    if (video.current) stop.current = measure(video.current, setNow);
  };
  const cancel = () => {
    stop.current?.();
    setNow({ step: "idle" });
  };

  const open = OPEN.includes(now.step);
  const face = box(FACE);
  return (
    <div className={`ux cs pl ${headingSerif.variable}`}>
      <h1 className="sr-only">Your Pulse</h1>
      <section className="cs-panel" aria-label="Your pulse" data-step={now.step}>
        <div>
          <h2 className="ux-title">Your Pulse</h2>
          {!open && now.step !== "done" && <p className="ux-summary">Your camera tries to see your pulse. Then the heart beats at your speed.</p>}
        </div>

        <div className="pl-camera" hidden={!open || now.step === "working"}>
          <video ref={video} muted playsInline aria-label="Your camera" />
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <ellipse cx={face.x + face.width / 2} cy={face.y + face.height / 2} rx={face.width / 2} ry={face.height / 2} />
            <rect {...box(FOREHEAD)} rx="1.5" />
          </svg>
          {now.step === "reading" && (
            <strong className="pl-left" role="timer" aria-label={`${now.left} seconds left`}>
              {now.left}
            </strong>
          )}
        </div>

        <div aria-live="polite" className="cs-live">
          {now.step === "opening" && <p className="cs-finding">Allow the camera to begin.</p>}
          {now.step === "ready" && <p className="cs-finding">{now.why ? AGAIN[now.why] : "Put your face in the outline and your forehead in the box."}</p>}
          {now.step === "reading" && <p className="cs-finding">Reading. Sit still.</p>}
          {now.step === "working" && <p className="cs-finding">Working out your pulse. The camera is off again.</p>}
          {now.step === "done" && (
            <div className="cs-answer">
              <strong>{now.bpm}</strong>
              <span>beats a minute</span>
            </div>
          )}
          {now.step === "done" && <p className="cs-note">An estimate. The camera is off again.</p>}
          {now.step === "failed" && <p className="cs-finding">{FAILED[now.why]}</p>}
        </div>

        {open ? (
          <button type="button" className="ux-btn cs-run" onClick={cancel}>
            Stop
          </button>
        ) : (
          <div className="cs-next">
            <button type="button" className="ux-btn ux-btn--primary" onClick={start}>
              <Camera aria-hidden="true" size={18} />
              {now.step === "done" ? "Measure again" : now.step === "failed" ? "Try again" : "Start camera"}
            </button>
            <p className="cs-note">It takes about 25 seconds. The video stays in your browser. Only the colour of your forehead, as numbers, goes to our server. Nothing is saved.</p>
          </div>
        )}

        <p className="cs-note">
          <b>An experiment, for learning only.</b> This is not a medical device. The moving heart is an animation at your pulse speed. It does not show how your own heart pumps.
        </p>

        <details className="ux-about cs-about">
          <summary>Can I trust this?</summary>
          <p>Not yet. It has not been compared with a finger pulse meter on real people, so nobody knows how often it is right.</p>
          <p>Each heartbeat pushes blood into the skin and changes its colour a little. The page follows that change on your forehead for 20 seconds. If it finds no clear rhythm, it gives no number.</p>
          <p>It only looks for 50 to 180 beats a minute. Movement, weak light and make-up make it harder. Camera pulse reading is known to work less well on darker skin.</p>
          <p>If you feel unwell, do not wait for a number here: get medical help.</p>
          <p>
            The pulse is worked out by the code of <a href="https://github.com/thearn/webcam-pulse-detector">webcam-pulse-detector</a> (thearn, Apache 2.0), in steps of about 7 beats a minute.
          </p>
        </details>
      </section>

      <div className="cs-middle">
        <section className="ux-stage-card ux-stage-wrap cs-stage" aria-label="3D heart" data-mode="outside">
          <Viewport
            selectedId={selected}
            inspectedId={null}
            cut={null}
            layers={LAYERS}
            reducedMotion={reducedMotion}
            onSelect={setSelected}
            onInspect={() => {}}
            bpm={now.step === "done" ? now.bpm : null}
          />
        </section>
      </div>
    </div>
  );
}
