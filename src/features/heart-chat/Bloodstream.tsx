"use client";

import { useEffect, useRef } from "react";

/**
 * The page's living background: a blood vessel with red cells drifting through it. While the heart is on show the
 * vessel bends to run through it, so blue cells arrive at the heart and red ones leave it. Decoration only.
 */
const FPS = 30;
const CELLS = 46;
type Point = readonly [number, number];
/** Six points across the page, in shares of its width and height. */
const HOME: readonly Point[] = [[-0.08, 0.93], [0.14, 0.7], [0.4, 0.8], [0.62, 0.42], [0.86, 0.16], [1.08, 0.2]];
const throughHeart = (x: number, y: number): readonly Point[] => [[-0.08, 0.2], [0.1, 0.08], [x, y], [Math.min(x + 0.24, 0.72), 0.86], [0.82, 0.8], [1.08, 0.9]];
const HEART_AT = 2 / 5;

/** A red blood cell seen from above: a disc that is thinner in the middle. */
function cellPicture(edge: string, middle: string, blur: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 96;
  const c = canvas.getContext("2d")!;
  if (blur) c.filter = `blur(${blur}px)`;
  const g = c.createRadialGradient(48, 48, 3, 48, 48, 38);
  g.addColorStop(0, middle);
  g.addColorStop(0.42, middle);
  g.addColorStop(0.72, edge);
  g.addColorStop(1, edge);
  c.fillStyle = g;
  c.beginPath();
  c.arc(48, 48, 38, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = "rgba(255,255,255,.4)";
  c.lineWidth = 4;
  c.beginPath();
  c.arc(48, 48, 31, Math.PI * 1.08, Math.PI * 1.5);
  c.stroke();
  return canvas;
}

/** A smooth line through the points, at t from 0 to 1. */
function along(p: readonly Point[], t: number): [number, number] {
  const f = Math.min(Math.max(t, 0), 0.9999) * (p.length - 1);
  const i = Math.floor(f);
  const u = f - i;
  const at = (n: number) => p[Math.min(Math.max(n, 0), p.length - 1)];
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  const mix = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u ** 3);
  return [mix(0), mix(1)];
}

export function Bloodstream({ heart, busy }: { /** The heart is on show, somewhere inside .hs. */ heart: boolean; busy: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const wish = useRef({ heart, busy });
  const wake = useRef(() => {});
  useEffect(() => {
    wish.current = { heart, busy };
    wake.current();
  }, [heart, busy]);

  useEffect(() => {
    const el = canvas.current;
    const c = el?.getContext("2d");
    if (!el || !c) return; // no canvas: the page keeps its plain background
    const still = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const red = [cellPicture("#d62828", "#a3121f", 0), cellPicture("#d62828", "#a3121f", 5)];
    const blue = [cellPicture("#3b82f6", "#1d4fb8", 0), cellPicture("#3b82f6", "#1d4fb8", 5)];
    // Spread evenly, but never in step. `lane` is the place across the vessel, `near` the distance to the eye.
    const cells = Array.from({ length: CELLS }, (_, i) => {
      const r = (n: number) => (Math.sin((i + 1) * n) * 43758.5453) % 1;
      const share = (n: number) => Math.abs(r(n));
      return { t: (i + share(12.9)) / CELLS, lane: share(78.2) * 2 - 1, near: share(37.7), turn: share(93.9) * 6.28, spin: 0.3 + share(23.1) * 0.8, pace: 0.8 + share(61.3) * 0.4 };
    });
    let w = 0;
    let h = 0;
    let merged = 0; // 0: the vessel runs by itself. 1: it runs through the heart.
    let speed = 1;
    let target: Point = [0.36, 0.45];
    let last = 0;
    let frame = 0;
    const measure = () => {
      const ratio = Math.min(window.devicePixelRatio, 1.25);
      w = el.clientWidth;
      h = el.clientHeight;
      el.width = Math.max(1, Math.round(w * ratio));
      el.height = Math.max(1, Math.round(h * ratio));
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      wake.current();
    };
    const draw = (time: number) => {
      frame = still ? 0 : requestAnimationFrame(draw);
      if (!still && time - last < 1000 / FPS - 2) return;
      const dt = Math.min((time - last) / 1000, 0.08);
      last = time;
      const want = wish.current;
      const share = (rate: number) => (still ? 1 : 1 - Math.exp(-dt * rate));
      merged += ((want.heart ? 1 : 0) - merged) * share(1.8);
      speed += ((want.busy ? 2.6 : 1) - speed) * share(2.5);
      if (want.heart) {
        const page = el.getBoundingClientRect();
        const box = el.parentElement?.querySelector(".hs-stage")?.getBoundingClientRect();
        if (box?.width) target = [(box.left + box.width / 2 - page.left) / w, (box.top + box.height * 0.5 - page.top) / h];
      }
      const bent = throughHeart(...target);
      const path = HOME.map(([x, y], i): Point => [(x + (bent[i][0] - x) * merged) * w, (y + (bent[i][1] - y) * merged) * h]);
      const wide = Math.min(w * 0.26, h * 0.25) * (1 - 0.22 * merged);
      const pulse = still ? 0 : Math.max(0, Math.sin((time / 1000) * 7.2)) ** 4; // about 70 beats a minute

      c.clearRect(0, 0, w, h);
      // The vessel: wall, inside and a soft light along it.
      const line = new Path2D();
      for (let i = 0; i <= 72; i++) line.lineTo(...along(path, i / 72));
      const tint = (blueShare: number, alpha: number) => {
        const g = c.createLinearGradient(path[0][0], 0, path[5][0], 0);
        const mid = Math.min(Math.max((path[2][0] - path[0][0]) / (path[5][0] - path[0][0]), 0.1), 0.9);
        const cold = `rgba(${Math.round(214 - 155 * blueShare)},${Math.round(40 + 90 * blueShare)},${Math.round(40 + 206 * blueShare)},${alpha})`;
        g.addColorStop(0, cold);
        g.addColorStop(mid * 0.92, cold);
        g.addColorStop(Math.min(1, mid * 1.12), `rgba(214,40,40,${alpha})`);
        g.addColorStop(1, `rgba(214,40,40,${alpha})`);
        return g;
      };
      c.lineCap = "round";
      c.lineJoin = "round";
      const layers: [number, string | CanvasGradient][] = [[1.16 + pulse * 0.03, tint(merged, 0.1)], [1, tint(merged, 0.1)], [0.93, "rgba(255,246,244,.6)"], [0.8, tint(merged, 0.06)]];
      for (const [size, style] of layers) {
        c.lineWidth = wide * size;
        c.strokeStyle = style;
        c.stroke(line);
      }
      // Light around the heart, so the blood seems to come out of it.
      if (merged > 0.02) {
        const [x, y] = path[2];
        const r = Math.min(w, h) * (0.4 + pulse * 0.03);
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(255,214,206,${0.95 * merged})`);
        g.addColorStop(0.55, `rgba(255,224,218,${0.6 * merged})`);
        g.addColorStop(1, "rgba(255,236,232,0)");
        c.fillStyle = g;
        c.fillRect(x - r, y - r, r * 2, r * 2);
      }
      for (const cell of cells) {
        cell.t = (cell.t + dt * 0.034 * speed * cell.pace * (0.75 + pulse * 0.9)) % 1;
        cell.turn += dt * cell.spin * speed;
        const [x, y] = along(path, cell.t);
        const [nx, ny] = along(path, cell.t + 0.004);
        const long = Math.hypot(nx - x, ny - y) || 1;
        const off = cell.lane * wide * 0.36;
        const size = wide * (0.1 + cell.near * 0.13);
        // They sink into the heart and come out of it again.
        const inside = merged * Math.max(0, 1 - Math.abs(cell.t - HEART_AT) / 0.07);
        const ends = Math.min(1, cell.t * 14, (1 - cell.t) * 14);
        const cold = merged > 0.5 && cell.t < HEART_AT;
        c.save();
        c.globalAlpha = (0.5 + cell.near * 0.38) * ends * (1 - inside);
        c.translate(x - ((ny - y) / long) * off, y + ((nx - x) / long) * off);
        c.rotate(cell.turn * 0.6);
        c.scale(1, 0.42 + 0.58 * Math.abs(Math.cos(cell.turn)));
        c.drawImage((cold ? blue : red)[cell.near < 0.3 ? 1 : 0], -size, -size, size * 2, size * 2);
        c.restore();
      }
    };
    wake.current = () => {
      if (still && !frame) frame = requestAnimationFrame(draw);
    };
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    measure();
    if (!still) frame = requestAnimationFrame(draw);
    return () => {
      wake.current = () => {};
      watch.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return <canvas ref={canvas} className="hcp-blood" aria-hidden="true" />;
}
