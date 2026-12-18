/**
 * Ghosting for Inspect mode: while one structure is inspected, every other structure fades to a faint, see-through
 * shell so the inspected one can be seen whole, in place. Pure data and helpers (no three.js); HeartViewerEngine
 * applies them each frame.
 *
 * Rules that keep selection, labels and the outline working:
 * - A ghost never writes depth. The selection outline is depth-tested against the frame, and the label's coverage
 *   check renders flat IDs; a ghost writing depth would make the inspected structure read as hidden behind it.
 * - A ghost is left out of picking and out of the label's coverage render as soon as an inspection starts, so a click
 *   or the label can only ever land on the inspected structure.
 * - A ghost casts no shadow once it is mostly faded, so the inspected structure is not darkened by shapes the viewer
 *   can barely see.
 * - The inspected structure is not moved: it is shown exactly where it sits in the donor heart (no selection lift).
 */

export const GHOST = {
  /** Opacity of a fully faded structure (about 15%: visible as context, never competing with the inspected one). */
  opacity: 0.15,
  /** Ghost amount above which a structure stops casting shadows. */
  shadowOffAbove: 0.5,
} as const;

/** How faded a structure should be: 1 for every structure other than the inspected one, 0 otherwise. */
export function ghostTarget(id: string, inspectedId: string | null): 0 | 1 {
  return inspectedId !== null && id !== inspectedId ? 1 : 0;
}

export interface GhostLook {
  opacity: number;
  /** Drawn in the transparent pass (any fade at all). */
  transparent: boolean;
  depthWrite: boolean;
  castShadow: boolean;
  /** Both faces drawn (solid structures always; ghosts only when their winding cannot be trusted). */
  doubleSided: boolean;
}

/**
 * Material settings for a ghost amount between 0 (solid) and 1 (fully faded).
 *
 * `outerShellOnly`: the structure's source mesh is wound consistently outward (checked edge by edge for the chambers
 * and great vessels; see look.ts), so its ghost can show front faces only: one faint outer shell. Drawing the inner
 * walls too would stack several translucent layers (the right ventricle's trabeculated interior especially) into a
 * cloudy veil over the inspected structure. Structures whose winding is not consistent (part of the left coronary
 * artery is wound inward) keep both faces, so no part of them disappears.
 */
export function ghostLook(amount: number, outerShellOnly = false): GhostLook {
  const a = Math.min(Math.max(amount, 0), 1);
  if (a === 0) return { opacity: 1, transparent: false, depthWrite: true, castShadow: true, doubleSided: true };
  return {
    opacity: 1 - a * (1 - GHOST.opacity),
    transparent: true,
    depthWrite: false,
    castShadow: a <= GHOST.shadowOffAbove,
    doubleSided: !outerShellOnly,
  };
}

/** Whether a structure takes part in picking and in the label's coverage render. */
export function isInteractive(id: string, inspectedId: string | null): boolean {
  return inspectedId === null || id === inspectedId;
}
