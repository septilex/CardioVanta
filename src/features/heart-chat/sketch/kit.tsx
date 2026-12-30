"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** What every drawing shares: its colours, its clock, its moving blood cells and its controls. */
export const INK = "#1b1416";
export const RED = "#e3242f";
export const WINE = "#a3121f";
export const BLUE = "#2f6fe0";
export const CREAM = "#fff6e9";
export const PLAQUE = "#f6b73c";
export const LINE = { stroke: INK, strokeWidth: 5, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export interface DrawingProps {
  /** Which form of the drawing a step needs, such as "clot" for the artery. */
  kind: string;
}

const still = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Calls `draw` for every frame with the seconds since the last one. It writes to the picture directly, so a moving
 * drawing never makes React work. With reduced motion it draws once after every change, and nothing moves.
 */
export function useFrames(draw: (dt: number, time: number) => void) {
  const latest = useRef(draw);
  useEffect(() => {
    latest.current = draw;
    if (still()) draw(0, 0);
  });
  useEffect(() => {
    if (still()) return;
    let frame = 0;
    let last = 0;
    const step = (now: number) => {
      frame = requestAnimationFrame(step);
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      latest.current(dt, now / 1000);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, []);
}

/** A number between 0 and 1 that looks random but is the same every time. */
export const share = (i: number, n: number) => Math.abs((Math.sin((i + 1) * n) * 43758.5453) % 1);
export const clamp = (n: number, low = 0, high = 1) => Math.max(low, Math.min(high, n));

export interface Spot {
  x: number;
  y: number;
  /** 0 hides the cell. */
  size?: number;
  color?: string;
}
/** Moves the cells of a <Cells> group. `at` says where the cell with this number is now. */
export function placeCells(group: SVGGElement | null, at: (i: number) => Spot) {
  if (!group) return;
  for (let i = 0; i < group.children.length; i++) {
    const { x, y, size = 1, color } = at(i);
    const cell = group.children[i];
    cell.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${i * 47}) scale(${size.toFixed(2)})`);
    if (color && cell.getAttribute("fill") !== color) cell.setAttribute("fill", color);
  }
}
export function Cells({ count, group, size = 11 }: { count: number; group: React.Ref<SVGGElement>; size?: number }) {
  return (
    <g ref={group}>
      {Array.from({ length: count }, (_, i) => (
        <g key={i} fill={RED} transform="scale(0)">
          <ellipse rx={size} ry={size * 0.72} stroke={INK} strokeWidth="2.5" />
          <ellipse rx={size * 0.45} ry={size * 0.28} fill="rgb(0 0 0 / 25%)" />
        </g>
      ))}
    </g>
  );
}

/** The picture, one line that says what it shows now, and its controls. */
export function Board({ label, says, view = "0 0 640 400", children, controls }: { label: string; says: ReactNode; view?: string; children: ReactNode; controls?: ReactNode }) {
  return (
    <>
      <svg className="sk-art" viewBox={view} role="img" aria-label={label}>
        {children}
      </svg>
      <p className="sk-says" role="status">
        {says}
      </p>
      {controls && <div className="sk-controls">{controls}</div>}
    </>
  );
}
export function Slider({ label, low, high, value, onChange, min = 0, max = 1, step = 0.01, says }: { label: string; /** Words at the two ends. */ low: string; high: string; value: number; onChange(value: number): void; min?: number; max?: number; step?: number; says?: string }) {
  return (
    <label className="sk-slider">
      <b>{label}</b>
      <span aria-hidden="true">{low}</span>
      <input type="range" min={min} max={max} step={step} value={value} aria-valuetext={says} onChange={(e) => onChange(Number(e.target.value))} style={{ "--at": `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} />
      <span aria-hidden="true">{high}</span>
    </label>
  );
}
export function Chips<T extends string>({ label, all, value, onChange }: { label: string; all: readonly (readonly [T, string])[]; value: T; onChange(value: T): void }) {
  return (
    <div className="sk-chips" role="group" aria-label={label}>
      {all.map(([id, name]) => (
        <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}
export function Press({ children, onClick, pressed }: { children: ReactNode; onClick(): void; pressed?: boolean }) {
  return (
    <button type="button" className="sk-press" aria-pressed={pressed} onClick={onClick}>
      {children}
    </button>
  );
}
