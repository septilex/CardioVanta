"use client";

import { Camera, Eye, Sun, Timer } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { measure, type Pulse } from "../../lib/pulse/camera";
import { FACE, FOREHEAD } from "../../lib/pulse/look";
import { SECONDS } from "../../lib/pulse/read";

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

const TIPS = [
  { icon: Sun, text: "Face a light" },
  { icon: Eye, text: "Keep your forehead free" },
  { icon: Timer, text: "Sit still for 25 seconds" },
];

const box = ([left, top, right, bottom]: readonly number[]) => ({ x: left * 100, y: top * 100, width: (right - left) * 100, height: (bottom - top) * 100 });

/** What the big line under the circle says. */
function said(now: Pulse): string {
  switch (now.step) {
    case "idle":
      return "";
    case "opening":
      return "Allow the camera to begin.";
    case "ready":
      return now.why ? AGAIN[now.why] : "Put your face in the outline.";
    case "reading":
      return "Reading. Sit still.";
    case "working":
      return "Working out your pulse. The camera is off again.";
    case "done":
      return "An estimate. The camera is off again.";
    case "failed":
      return FAILED[now.why];
  }
}

export function PulseReader() {
  const [now, setNow] = useState<Pulse>({ step: "idle" });
  const video = useRef<HTMLVideoElement>(null);
  const stop = useRef<(() => void) | null>(null);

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
  const filming = now.step === "ready" || now.step === "reading";
  const face = box(FACE);
  const read = now.step === "reading" ? 1 - now.left / SECONDS : now.step === "working" || now.step === "done" ? 1 : 0;
  return (
    <section className="pl" aria-label="Your pulse" data-step={now.step}>
      <header className="pl-head">
        <h1>Your Pulse</h1>
        <p>An experiment: your camera looks for your heartbeat in the colour of your skin.</p>
      </header>

      <div className="pl-lens" style={(now.step === "done" ? { "--beat": `${60 / now.bpm}s` } : undefined) as CSSProperties | undefined}>
        <div className="pl-glass">
          <video ref={video} muted playsInline aria-label="Your camera" hidden={!filming} />
          {now.step === "done" ? (
            <p className="pl-answer">
              <strong>{now.bpm}</strong>
              <span>beats a minute</span>
            </p>
          ) : (
            <svg className="pl-face" viewBox="0 0 100 100" aria-hidden="true">
              <ellipse cx={face.x + face.width / 2} cy={face.y + face.height / 2} rx={face.width / 2} ry={face.height / 2} />
              <rect {...box(FOREHEAD)} rx="2" />
              {!filming && <path d="M39 47q3-2.5 6 0M55 47q3-2.5 6 0M50 49v9q-1.5 1.5-3 1M43 68q7 5 14 0M42 82.5v5Q22 91 14 100M58 82.5v5Q78 91 86 100" />}
            </svg>
          )}
        </div>
        <svg className="pl-ring" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="48.5" />
          <circle cx="50" cy="50" r="48.5" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - read} />
        </svg>
        {now.step === "reading" && (
          <strong className="pl-left" role="timer" aria-label={`${now.left} seconds left`}>
            {now.left}
          </strong>
        )}
      </div>

      <p className="pl-said" aria-live="polite">
        {said(now)}
      </p>
      {now.step === "idle" && (
        <ul className="pl-tips">
          {TIPS.map(({ icon: Icon, text }) => (
            <li key={text}>
              <Icon aria-hidden="true" size={18} />
              {text}
            </li>
          ))}
        </ul>
      )}

      {open ? (
        <button type="button" className="pl-btn" onClick={cancel}>
          Stop
        </button>
      ) : (
        <button type="button" className="pl-btn is-main" onClick={start}>
          <Camera aria-hidden="true" size={20} />
          {now.step === "done" ? "Measure again" : now.step === "failed" ? "Try again" : "Start camera"}
        </button>
      )}

      <footer className="pl-foot">
        <p>The video stays in your browser. Only the colour of your forehead, as numbers, goes to our server. Nothing is saved.</p>
        <p>
          <b>An experiment, for learning only.</b> This is not a medical device.
        </p>
        <details>
          <summary>Can I trust this?</summary>
          <p>Not yet. It has not been compared with a finger pulse meter on real people, so nobody knows how often it is right.</p>
          <p>Each heartbeat pushes blood into the skin and changes its colour a little. The page follows that change on your forehead for 20 seconds. If it finds no clear rhythm, it gives no number.</p>
          <p>It only looks for 50 to 180 beats a minute. Movement, weak light and make-up make it harder. Camera pulse reading is known to work less well on darker skin.</p>
          <p>If you feel unwell, do not wait for a number here: get medical help.</p>
          <p>
            The pulse is worked out by the code of <a href="https://github.com/thearn/webcam-pulse-detector">webcam-pulse-detector</a> (thearn, Apache 2.0), from the whole 20 seconds, in steps of about 3 beats a minute.
          </p>
        </details>
      </footer>
    </section>
  );
}
