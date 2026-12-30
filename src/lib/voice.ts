/**
 * The chat character's voice and ears. His lessons are recordings that come with the site (scripts/library/speak.py
 * --record), so they are heard on the public site too. Anything else he says, and all he hears, needs the library on
 * this same computer: a spoken question goes to it and nowhere else, and is not saved.
 */
export type Phase = "off" | "loading" | "playing" | "paused" | "done";
/** "opening": the microphone is not on yet, so nobody should speak yet. */
export type Ear = "idle" | "opening" | "listening" | "understanding";
/** How she says it: gently, with a dry pause before the joke, or as a teacher. */
export type Tone = "calm" | "fun" | "plain";
export interface Voice {
  /** What he is saying, or said last. */
  text: string;
  phase: Phase;
  /** How long it takes to say. 0 when it came too late to match the words on the page to it. */
  seconds: number;
  /** Her voice took too long: the words are shown without it. */
  late: boolean;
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
/** The words of a reply wait for her voice this long, so that they come together. */
const SHOWN_ANYWAY_MS = 5000;
const KEPT = 24;
const SILENT: Voice = { text: "", phase: "off", seconds: 0, late: false, loud: true, ear: "idle" };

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
async function spokenNow(text: string, tone: Tone) {
  if (!ON) return null;
  const response = await fetch(`/library-api/say`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, tone }), signal: AbortSignal.timeout(60_000) });
  return response.ok ? URL.createObjectURL(await response.blob()) : null;
}
/** The address of the sound; null when she can't say it here. */
function soundOf(text: string, recorded: boolean, tone: Tone) {
  let sound = sounds.get(text);
  if (!sound) {
    sound = (recorded ? recording(text) : spokenNow(text, tone)).catch(() => null);
    sounds.set(text, sound);
    if (sounds.size > KEPT) {
      const [oldest, address] = sounds.entries().next().value!;
      sounds.delete(oldest);
      void address.then((url) => url?.startsWith("blob:") && URL.revokeObjectURL(url));
    }
  }
  return sound;
}
/** A recording is one sound. Anything else is made and played sentence by sentence, so she starts after the first. */
const wholeSentences = (text: string) => text.match(/[^.!?]+(?:[.!?]+(?=\s|$)|[.!?]+|$)["')]*\s*/g)?.reduce<string[]>((all, part) => {
  const before = all.at(-1);
  // "3.5" and "Dr." do not end a sentence, and one lonely word is said with the next.
  if (before !== undefined && (!/\s$/.test(before) || /\b(Dr|Mr|Mrs|vs|e\.g|i\.e)\.\s*$/.test(before) || before.trim().length < 5)) all[all.length - 1] = before + part;
  else all.push(part);
  return all;
}, []).map((part) => part.trim()).filter(Boolean) ?? [text];

/** A long first sentence is begun at its first comma, so that nobody waits for all of it. */
function sentences(text: string) {
  const [first, ...others] = wholeSentences(text);
  const comma = first.length > 55 ? first.slice(18, -15).search(/[,;:]\s/) : -1;
  return comma < 0 ? [first, ...others] : [first.slice(0, comma + 19), first.slice(comma + 19).trim(), ...others];
}

let player: HTMLAudioElement | null = null;
let begun = false;
let turn = 0;
/** Lets a reply that was held between two sentences go on. */
let release: (() => void) | null = null;
export function hush() {
  turn++;
  player?.pause();
  player = null;
  begun = false;
  release?.();
  release = null;
  if (state.phase !== "off") set({ phase: "off" });
}
/** In a hard moment she speaks a little slower, at the same pitch. */
const GENTLE_PACE = 0.92;
/** The breath between two sentences. */
const BREATH: Record<Tone, number> = { calm: 600, fun: 480, plain: 420 };
/** Says a text, and gets the one after it ready. */
export async function say(text: string, recorded: boolean, after?: string, tone: Tone = "plain") {
  hush();
  if (!state.loud) return;
  const mine = turn;
  const asked = performance.now();
  set({ text, phase: "loading", seconds: 0, late: false });
  const parts = recorded ? [text] : sentences(text);
  // Only one sentence ahead: what is left of a reply that was cut short would hold up the next one.
  const ahead = (i: number) => {
    if (i < parts.length) void soundOf(parts[i], recorded, tone);
    else if (after) void soundOf(recorded ? after : sentences(after)[0], recorded, tone);
  };
  const breath = (i: number) => (/[,;:]$/.test(parts[i - 1]) ? 90 : BREATH[tone]);
  const still = () => mine === turn;
  const patience = window.setTimeout(() => still() && state.phase === "loading" && set({ late: true }), SHOWN_ANYWAY_MS);
  const url = await Promise.race([soundOf(parts[0], recorded, tone), new Promise<null>((late) => window.setTimeout(() => late(null), LONGEST_WAIT_MS))]);
  window.clearTimeout(patience);
  if (!still()) return;
  if (!url) return set({ phase: "off" });
  ahead(1);
  const pace = tone === "calm" ? GENTLE_PACE : 1;
  /** Plays one sound, and says whether it came to its end. */
  const play = (address: string, i: number) => {
    const audio = new Audio(address);
    audio.playbackRate = pace;
    player = audio;
    return new Promise<boolean>((ended) => {
      audio.onplaying = () => {
        if (!still()) return;
        const inTime = recorded ? performance.now() - asked < TOO_LATE_MS : !state.late;
        const long = Number.isFinite(audio.duration) ? audio.duration / pace : 0;
        // Of a reply in parts only the first is known: the rest is taken to go at the same speed.
        const whole = parts.length > 1 ? (long * text.length) / parts[0].length + ((parts.length - 1) * BREATH[tone]) / 1000 : long;
        set({ phase: "playing", seconds: state.seconds || (i === 0 && inTime ? whole : 0) });
        begun = true;
      };
      audio.onended = () => {
        if (still() && i === parts.length - 1) set({ phase: "done" });
        ended(true);
      };
      audio.onerror = () => {
        sounds.delete(parts[i]);
        ended(false);
      };
      // A browser that lets no page make a sound before it is pressed: the words are on the page all the same.
      if (state.phase !== "paused") audio.play().catch(() => still() && state.phase !== "paused" && ended(false));
    });
  };
  void (async () => {
    let ok = await play(url, 0);
    for (let i = 1; ok && still() && i < parts.length; i++) {
      player = null;
      const [next] = await Promise.all([soundOf(parts[i], recorded, tone), new Promise((r) => window.setTimeout(r, breath(i)))]);
      if (still() && state.phase === "paused") await new Promise<void>((r) => (release = r));
      if (!still()) return;
      ahead(i + 1);
      ok = !!next && (await play(next, i));
    }
    if (still() && !ok) set({ phase: "off" });
  })();
}
/** Also while her sound is still being made: it then waits for goOn. */
export function hold() {
  if (state.phase !== "playing" && state.phase !== "loading") return;
  player?.pause();
  set({ phase: "paused" });
}
export function goOn() {
  if (state.phase !== "paused") return;
  if (player) return void player.play().catch(() => {});
  set({ phase: begun ? "playing" : "loading" });
  release?.();
  release = null;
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
