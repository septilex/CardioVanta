"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import TURNS from "../../content/anatomy/heart-anatomy-v3.turns.json";
import DRAWING from "../../content/anatomy/heart-anatomy-v3.drawing.json";
import { MODEL_URL } from "../../app/explorer/unified/CanonicalViewport";
import { BY_ID, LAYER_OF_CATEGORY, MANIFEST, STRUCTURES, isInner, shortName, viewOf } from "../../app/explorer/unified/content";
import { createHeartViewer } from "../../lib/explorer/engine/HeartViewerEngine";
import type { HeartViewer, ViewerLayer, ViewerState } from "../../lib/explorer/types";
import { GROUPS, type View } from "./engine/scene";
import { ask, getChat, subscribeChat } from "./store";

const LAYERS: Record<ViewerLayer, boolean> = { fat: true, coronary: true, conduction: false, pericardium: false };
/** Drawing the heart and writing the answer share one graphics card: at every frame, answers took twice as long. */
const BEAT_FPS = 30;
/** The heart beats faster while an answer is being found. */
const BUSY_SPEED = 1.6;
/** How near a close look comes: the part, with enough of the heart around it to know where it is. */
const CLOSE = 0.72;
const LAD = "left-anterior-descending-artery";
const SPEEDS = { slow: 0.45, fast: 1.9 };

const REDUCED = "(prefers-reduced-motion: reduce)";
function subscribeReduced(listener: () => void) {
  const q = window.matchMedia?.(REDUCED);
  q?.addEventListener("change", listener);
  return () => q?.removeEventListener("change", listener);
}

/** Puts a part's name at x, but never over the edge of a narrow screen. */
function keepInside(tag: HTMLElement | null, x: number) {
  if (!tag?.parentElement) return;
  const half = tag.offsetWidth / 2 + 10;
  tag.style.left = `${Math.round(Math.max(half, Math.min(x, tag.parentElement.clientWidth - half)))}px`;
}

/** The living 3D heart the character points at. Pressing a part offers a question about it. */
export default function HeartScene({ view, beating, onReady, onView, onClose }: { view: View; beating: boolean; onReady(ready: boolean): void; onView(view: View): void; onClose(): void }) {
  const stage = useRef<HTMLDivElement>(null);
  const hover = useRef<HTMLSpanElement>(null);
  const viewer = useRef<HeartViewer | null>(null);
  const [state, setState] = useState<ViewerState>("loading");
  const [progress, setProgress] = useState(0);
  const [mark, setMark] = useState<{ x: number; y: number } | null>(null);
  const { busy } = useSyncExternalStore(subscribeChat, getChat, getChat);
  const reduced = useSyncExternalStore(subscribeReduced, () => !!window.matchMedia?.(REDUCED).matches, () => false);
  const startReduced = useRef(reduced);
  const latest = useRef({ view, onView, onReady });
  useEffect(() => {
    latest.current = { view, onView, onReady };
  }, [view, onView, onReady]);
  useEffect(() => {
    if (state === "loading") return;
    const tell = latest.current.onReady;
    tell(true);
    return () => tell(false);
  }, [state]);

  useEffect(() => {
    if (!stage.current) return;
    const made = createHeartViewer(stage.current, {
      modelUrl: MODEL_URL,
      variant: "realism",
      animated: true,
      stage: "light",
      frame: MANIFEST.frame,
      drawing: DRAWING,
      structures: STRUCTURES,
      reducedMotion: startReduced.current,
      beatFps: BEAT_FPS,
      callbacks: {
        onState: setState,
        onProgress: (fraction) => setProgress(fraction ?? 0.3),
        onSelect: (id) => latest.current.onView({ ...latest.current.view, part: id, block: false, note: undefined, picked: true }),
        onAnchor: () => {},
        onBeat: () => {},
        onFlow: () => {},
        onHover: (id, x, y) => {
          const tag = hover.current;
          const part = id ? BY_ID.get(id) : undefined;
          if (!tag || !stage.current) return;
          tag.hidden = !part;
          stage.current.style.cursor = part ? "pointer" : "";
          if (!part) return;
          tag.replaceChildren(shortName(part));
          tag.style.transform = `translate(${Math.round(x - tag.offsetWidth / 2)}px, ${Math.round(Math.max(8, y - 48))}px)`;
        },
      },
    });
    viewer.current = made;
    for (const [layer, shown] of Object.entries(LAYERS)) made.setLayer?.(layer as ViewerLayer, shown);
    return () => {
      made.dispose();
      viewer.current = null;
    };
  }, []);

  const { pace } = view;
  useEffect(() => {
    viewer.current?.setReducedMotion(reduced);
    if (state === "ready") viewer.current?.setBeat?.({ playing: beating && !reduced && pace !== "still" });
  }, [state, reduced, beating, pace]);
  useEffect(() => {
    if (state !== "ready") return;
    const speed = (n: number) => viewer.current?.setBeat?.({ speed: n });
    if (pace !== "uneven") return void speed(pace === "slow" || pace === "fast" ? SPEEDS[pace] : busy ? BUSY_SPEED : 1);
    // No two beats alike: the speed changes at uneven moments.
    let timer = 0;
    const next = () => {
      speed(0.5 + Math.random() * 1.9);
      timer = window.setTimeout(next, 250 + Math.random() * 650);
    };
    next();
    return () => window.clearTimeout(timer);
  }, [state, busy, pace]);

  useEffect(() => {
    const v = viewer.current;
    if (state !== "ready" || !v) return;
    const part = view.part ? BY_ID.get(view.part) : undefined;
    const own = part && LAYER_OF_CATEGORY[part.category];
    if (view.picked) {
      v.select(part?.id ?? null);
      return;
    }
    const cut = view.group ? null : (view.cut ?? (part && isInner(part) ? viewOf(part.id) : null));
    // A part no opened view shows (the sinus node) is shown through the faded heart instead.
    const alone = part && isInner(part) && !cut && !view.group ? part.id : null;
    // The viewer drops a selection whose layer is hidden: show layers before selecting on them, and hide them after.
    const layers = [own, view.group === "spark" && "conduction"];
    for (const layer of layers) if (layer) v.setLayer?.(layer as ViewerLayer, true);
    v.setWalls?.([]);
    v.inspect(alone);
    v.select(part?.id ?? null);
    for (const [layer, shown] of Object.entries(LAYERS)) if (!shown && !layers.includes(layer as ViewerLayer)) v.setLayer?.(layer as ViewerLayer, false);
    v.setGroup?.(null);
    v.setCut?.(cut);
    v.setFlow?.("chambers", !!view.flow);
    v.setFlow?.("coronary", !!view.coronary);
    // An opened or faded heart has its own view, and its parts are named in it.
    if (alone || cut) return;
    // Upright and whole, turned just far enough to see the part: tipping it over to face the part loses the heart.
    v.resetView();
    const turn = part ? (TURNS.turns as Record<string, number>)[part.id] : 0;
    if (turn) v.turn?.(turn);
    if (view.group) v.setGroup?.(GROUPS[view.group]);
    // The front wall is seen from where its artery was: the muscle around the same artery changes colour.
    if (view.wall) v.setWalls?.([view.wall], view.wall === "front_septal" ? null : view.wall);
    const near = view.close ? part?.id : view.wall === "front_septal" ? LAD : null;
    if (near) v.focus?.(near, CLOSE);
  }, [view, state]);

  // The selected part is named beside itself whenever the camera comes to rest, and its name is taken away while it moves.
  const id = view.part;
  useEffect(() => {
    const box = stage.current;
    if (state !== "ready" || !box || !id) return;
    let timer = 0;
    let was = "";
    const check = () => {
      const now = box.dataset.camera ?? "";
      if (now === was) return; // it is written again with every heartbeat frame
      was = now;
      window.clearTimeout(timer);
      if (now !== "rest") return setMark(null);
      timer = window.setTimeout(() => setMark(viewer.current?.locate?.([id])[0] ?? null), 140);
    };
    const watch = new MutationObserver(check);
    watch.observe(box, { attributes: true, attributeFilter: ["data-camera"] });
    timer = window.setTimeout(check, 60);
    return () => {
      watch.disconnect();
      window.clearTimeout(timer);
      setMark(null);
    };
  }, [state, id, view]);

  const part = id ? BY_ID.get(id) : undefined;
  const question = part && view.picked ? `What is the ${shortName(part).toLowerCase()}?` : null;
  const failed = state === "error" || state === "unsupported";

  return (
    <section className="hs" data-state={state} aria-label="3D heart">
      {/* The same heart, from the same place, until the live one is ready (or for good where 3D is not available). */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="hs-still" src="/heart-assistant/heart-still.webp" alt="" width={1000} height={1000} />
      <div ref={stage} className="hs-stage" />
      {mark && part && (
        <>
          {view.block && <i className="hs-block" style={{ left: mark.x, top: mark.y }} aria-hidden="true" />}
          <span ref={(el) => keepInside(el, mark.x)} className="hs-mark" data-block={view.block} style={{ top: mark.y }}>
            {view.block ? "Example blockage" : shortName(part)}
          </span>
        </>
      )}
      <span ref={hover} className="hs-hover" aria-hidden="true" hidden />
      <div className="hs-foot">
        {question ? (
          <button type="button" className="hs-ask" disabled={busy} onClick={() => void ask(question)}>
            {question}
          </button>
        ) : (
          <p className="hs-note" role="status">
            {state === "loading" ? `Loading the heart… ${Math.round(progress * 100)}%` : failed ? "The 3D heart can't be shown here, so this is a picture of it." : (view.note ?? "Drag to turn it. Press a part to ask about it.")}
          </p>
        )}
      </div>
      <button type="button" className="hs-close" aria-label="Close the heart" title="Close the heart" onClick={onClose}>
        <X aria-hidden="true" size={20} />
      </button>
    </section>
  );
}
