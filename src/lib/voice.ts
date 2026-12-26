/**
 * The chat character's voice and ears. His lessons are recordings that come with the site (scripts/library/speak.py
 * --record), so they are heard on the public site too. Anything else he says, and all he hears, needs the library on
 * this same computer: a spoken question goes to it and nowhere else, and is not saved.
 */
export type Phase = "off" | "loading" | "playing" | "paused" | "done";
/** "opening": the microphone is not on yet, so nobody should speak yet. */
export type Ear = "idle" | "opening" | "listening" | "understanding";
export interface Voice {
  /** What he is saying, or said last. */
  text: string;
  phase: Phase;
  /** How long it takes to say. 0 when it came too late to match the words on the page to it. */
  seconds: number;
  /** The visitor wants to hear him. */
  loud: boolean;
  ear: Ear;
}

const ON = process.env.LIBRARY_ON === "1";
const RECORDED = "/heart-assistant/voice/";
const SAVED_AS = "cardiovanta-voice";
const TOO_LATE_MS = 500;
/** A slow computer: the step is read instead, and its sound is kept for when it is shown again. */
const LONGEST_WAIT_MS = 8000;
const KEPT = 12;
const SILENT: Voice = { text: "", phase: "off", seconds: 0, loud: true, ear: "idle" };

let state = SILENT;
let remembered = false;
const listeners = new Set<() => void>();
const set = (next: Partial<Voice>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};
export const getVoice = () => state;
export const getServerVoice = () => SILENT;
export function subscribeVoice(listener: () => void) {
  listeners.add(listener);
  if (!remembered) {
    remembered = true;
    try {
      if (window.localStorage.getItem(SAVED_AS) === "off") set({ loud: false });
    } catch {} // storage is blocked: he is simply heard again next time
  }
  return () => void listeners.delete(listener);
}

/* ─── What he says ─── */
const sounds = new Map<string, Promise<string | null>>();
async function recording(text: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return `${RECORDED}${[...digest.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("")}.mp3`;
}
async function spokenNow(text: string) {
  if (!ON) return null;
  const response = await fetch(`/library-api/say`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(60_000) });
  return response.ok ? URL.createObjectURL(await response.blob()) : null;
}
/** The address of the sound; null when he can't say it here. */
function soundOf(text: string, recorded: boolean) {
  let sound = sounds.get(text);
  if (!sound) {
    sound = (recorded ? recording(text) : spokenNow(text)).catch(() => null);
    sounds.set(text, sound);
    if (sounds.size > KEPT) {
      const [oldest, address] = sounds.entries().next().value!;
      sounds.delete(oldest);
      void address.then((url) => url?.startsWith("blob:") && URL.revokeObjectURL(url));
    }
  }
  return sound;
}

let player: HTMLAudioElement | null = null;
let turn = 0;
export function hush() {
  turn++;
  player?.pause();
  player = null;
  if (state.phase !== "off") set({ phase: "off" });
}
/** Says a text, and gets the one after it ready. */
export async function say(text: string, recorded: boolean, after?: string) {
  hush();
  if (!state.loud) return;
  const mine = turn;
  const asked = performance.now();
  set({ text, phase: "loading", seconds: 0 });
  const sound = soundOf(text, recorded);
  if (after) void soundOf(after, recorded); // the library makes them one after the other
  const url = await Promise.race([sound, new Promise<null>((late) => window.setTimeout(() => late(null), LONGEST_WAIT_MS))]);
  if (mine !== turn) return;
  if (!url) return set({ phase: "off" });
  const audio = new Audio(url);
  player = audio;
  const still = () => mine === turn;
  audio.onplaying = () => still() && set({ phase: "playing", seconds: state.seconds || (performance.now() - asked < TOO_LATE_MS && Number.isFinite(audio.duration) ? audio.duration : 0) });
  audio.onended = () => still() && set({ phase: "done" });
  audio.onerror = () => {
    sounds.delete(text);
    if (still()) set({ phase: "off" });
  };
  // A browser that lets no page make a sound before it is pressed: the words are on the page all the same.
  if (state.phase !== "paused") audio.play().catch(() => still() && state.phase !== "paused" && set({ phase: "off" }));
}
/** Also while his sound is still being made: it then waits for goOn. */
export function hold() {
  if (state.phase !== "playing" && state.phase !== "loading") return;
  player?.pause();
  set({ phase: "paused" });
}
export function goOn() {
  if (state.phase !== "paused") return;
  if (player) player.play().catch(() => {});
  else set({ phase: "loading" });
}
export function setLoud(loud: boolean) {
  if (!loud) hush();
  set({ loud });
  try {
    window.localStorage.setItem(SAVED_AS, loud ? "on" : "off");
  } catch {}
}

/* ─── What he hears ─── */
const QUIET_MS = 1300; // this long without a voice after a question ends it
const NOBODY_MS = 6000;
const LONGEST_MS = 15_000;
const LOUD_ENOUGH = 0.018;
let finish: (() => void) | null = null;
export const stopListening = () => finish?.();

/** Records one spoken question until its end, and gives back its words: "" when nothing was heard. Fails when the microphone is not allowed. */
export async function listen(): Promise<string> {
  if (!ON || state.ear !== "idle") return "";
  hush();
  set({ ear: "opening" });
  let microphone: MediaStream | null = null;
  let sense: AudioContext | null = null;
  try {
    microphone = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    const recorder = new MediaRecorder(microphone);
    const parts: Blob[] = [];
    recorder.ondataavailable = (e) => parts.push(e.data);
    const ended = new Promise<void>((done) => (recorder.onstop = () => done()));
    sense = new AudioContext();
    await sense.resume();
    const meter = sense.createAnalyser();
    meter.fftSize = 1024;
    sense.createMediaStreamSource(microphone).connect(meter);
    const wave = new Float32Array(meter.fftSize);
    await new Promise<void>((on) => {
      recorder.onstart = () => on();
      recorder.start();
    });
    set({ ear: "listening" });
    const began = performance.now();
    let voiced = 0; // when a voice was last heard
    finish = () => recorder.state !== "inactive" && recorder.stop();
    const watch = window.setInterval(() => {
      meter.getFloatTimeDomainData(wave);
      const now = performance.now();
      if (Math.sqrt(wave.reduce((n, x) => n + x * x, 0) / wave.length) > LOUD_ENOUGH) voiced = now;
      if (now - began > LONGEST_MS || (voiced ? now - voiced > QUIET_MS : now - began > NOBODY_MS)) finish?.();
    }, 60);
    await ended;
    window.clearInterval(watch);
    if (!voiced) return "";
    set({ ear: "understanding" });
    const sound = new Blob(parts, { type: "audio/webm" });
    const response = await fetch(`/library-api/hear`, { method: "POST", headers: { "Content-Type": "audio/webm" }, body: sound, signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error("not heard");
    return ((await response.json()) as { text: string }).text;
  } finally {
    finish = null;
    microphone?.getTracks().forEach((t) => t.stop());
    void sense?.close();
    set({ ear: "idle" });
  }
}
