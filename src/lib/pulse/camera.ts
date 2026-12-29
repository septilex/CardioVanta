/**
 * Opens the camera, reads the pulse once and closes the camera again. Pictures are looked at in memory and dropped. Only
 * the forehead's average colours are sent to our server, where webcam-pulse-detector's code works out the pulse
 * (backend/app/services/webcam_pulse_detector.py). readPulse here only decides whether there is a pulse to work out.
 */
import { workOutPulse } from "../api";
import { lookAt, troubleWith, type Look, type Trouble } from "./look";
import { readPulse, SECONDS } from "./read";

export type Pulse =
  | { step: "idle" }
  | { step: "opening" }
  /** Time to sit still before the reading begins; `why` it began again. */
  | { step: "ready"; why: Trouble | "unclear" | null }
  | { step: "reading"; left: number }
  | { step: "working" }
  | { step: "done"; bpm: number }
  | { step: "failed"; why: "unclear" | "lamp" | "blocked" | "no-camera" | "busy" | "stopped" | "slow" | "server" };

const READY_S = 3;
const TRIES = 3;
const LONGEST_S = 120; // the camera never stays on longer than this
const PICTURES = 1500; // the most our server takes; 20 seconds are about 600
const SERVER_MS = 60_000;
const LARGEST = 480;
const SLOWEST_FPS = 12;

type Failure = Extract<Pulse, { step: "failed" }>["why"];
const whyNot = (error: unknown): Failure => {
  const name = error instanceof DOMException ? error.name : "";
  return name === "NotAllowedError" || name === "SecurityError" ? "blocked" : name === "NotReadableError" ? "busy" : "no-camera";
};

/** Starts a reading and says how it goes; the answer stops it and closes the camera. */
export function measure(video: HTMLVideoElement, say: (now: Pulse) => void): () => void {
  let stream: MediaStream | null = null;
  let over = false;
  let left = false; // the visitor stopped it or went away
  let next = 0;
  const canvas = document.createElement("canvas");
  const ink = canvas.getContext("2d", { willReadFrequently: true });
  const timed = typeof video.requestVideoFrameCallback === "function";

  const stop = () => {
    over = true;
    if (timed) video.cancelVideoFrameCallback(next);
    else cancelAnimationFrame(next);
    stream?.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
    canvas.width = canvas.height = 0;
    document.removeEventListener("visibilitychange", hidden);
  };
  const end = (last: Pulse) => {
    if (over) return;
    stop();
    say(last);
  };
  const asking = new AbortController();
  const work = async (last: Look[]) => {
    end({ step: "working" }); // the camera is closed before anything is sent
    const timer = setTimeout(() => asking.abort(), SERVER_MS);
    let result: Pulse;
    try {
      const round = (v: number) => Math.round(v * 1000) / 1000;
      const bpm = await workOutPulse(last.map((l) => round(l.t - last[0].t)), last.map((l) => l.skin.map(round)), asking.signal);
      result = { step: "done", bpm: Math.round(bpm) };
    } catch {
      result = { step: "failed", why: "server" };
    }
    clearTimeout(timer);
    if (!left) say(result);
  };
  const hidden = () => document.hidden && end({ step: "failed", why: "stopped" });

  let looks: Look[] = [];
  let readySince: number | null = null;
  let reading = false;
  let tries = 0;
  let shown = -1;
  let began: number | null = null;

  const again = (why: Trouble | "unclear" | null) => {
    looks = [];
    readySince = null;
    reading = false;
    shown = -1;
    say({ step: "ready", why });
  };

  const picture = (t: number) => {
    const side = Math.min(video.videoWidth, video.videoHeight);
    if (!side || !ink) return;
    const size = Math.min(side, LARGEST);
    if (canvas.width !== size) canvas.width = canvas.height = size;
    ink.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, size, size);
    began ??= t;
    if (t - began > LONGEST_S) return end({ step: "failed", why: "unclear" });
    const look = lookAt(ink.getImageData(0, 0, size, size).data, size, t);
    const trouble = troubleWith(look, looks);
    // Before the reading, only the light matters: people are still moving into place.
    if (trouble && (reading || trouble !== "moved")) return again(trouble);
    if (!reading) {
      readySince ??= t;
      if (t - readySince < READY_S) return;
      reading = true;
    }
    looks.push(look);
    const long = t - looks[0].t;
    const wait = Math.max(1, Math.ceil(SECONDS - long));
    if (long < SECONDS) {
      if (wait !== shown) say({ step: "reading", left: (shown = wait) });
      return;
    }
    if (looks.length < long * SLOWEST_FPS) return end({ step: "failed", why: "slow" });
    const bpm = readPulse(looks);
    // A rhythm that the wall behind has as well comes from a lamp or a screen.
    if (bpm !== null && readPulse(looks.map(({ t: at, behind }) => ({ t: at, skin: behind }))) !== null) return end({ step: "failed", why: "lamp" });
    if (bpm !== null) return void work(looks.slice(-PICTURES));
    if (++tries >= TRIES) return end({ step: "failed", why: "unclear" });
    again("unclear");
  };

  let last = -1;
  const onFrame = (now: number) => {
    if (over) return;
    if (timed || video.currentTime !== last) {
      last = video.currentTime;
      picture(now / 1000);
    }
    if (!over) follow();
  };
  const follow = () => {
    next = timed ? video.requestVideoFrameCallback((now, about) => onFrame(about.captureTime ?? now)) : requestAnimationFrame(onFrame);
  };

  say({ step: "opening" });
  document.addEventListener("visibilitychange", hidden);
  (async () => {
    if (!navigator.mediaDevices?.getUserMedia) return end({ step: "failed", why: "no-camera" });
    const opened = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } } });
    stream = opened;
    if (over) return opened.getTracks().forEach((track) => track.stop()); // left while the browser was asking
    opened.getVideoTracks()[0]?.addEventListener("ended", () => end({ step: "failed", why: "stopped" }));
    video.srcObject = opened;
    await video.play();
    if (over) return;
    again(null);
    follow();
  })().catch((error) => end({ step: "failed", why: whyNot(error) }));
  return () => {
    left = true;
    asking.abort();
    stop();
  };
}
