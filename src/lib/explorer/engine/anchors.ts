/**
 * Label anchors for the selected structure: a point on the structure that the label's leader line can point at.
 *
 * Finding an anchor takes two steps. A coverage map (which structure each pixel of the structure's screen area shows;
 * in the browser this is one ID render of the scene) gives the visible pixels cheaply, and a distance transform picks
 * the ones deepest inside the visible area, away from any edge. Then the same ray a click on that pixel would use
 * confirms it, so "visible" always means "a click here selects this structure", and measures the margin around it.
 *
 * Everything here works on real three.js objects but needs no renderer (tests rasterise coverage by raycasting).
 * Screen positions are CSS pixels relative to the canvas, kept at full precision.
 */
import { Raycaster, Vector2, Vector3, type Intersection, type Object3D, type PerspectiveCamera, type Ray } from "three";
import type { AnchorState } from "../types";

/** The parts of a structure the anchor finder needs. Samples are vertices in the group's own space. */
export interface AnchorTarget {
  id: string;
  group: Object3D;
  samples: readonly Vector3[];
  /** The group's position while the structure is not selected (a selected structure lifts outward); default: origin. */
  home?: Vector3;
}

/**
 * Where an anchor's surface point is on screen with the structure back in its unselected position, and the margin a
 * click there has when nothing is selected. This is independent of the selection lift, so a click target can be taken
 * from it without the selected (lifted) geometry getting in the way.
 */
export interface HomeTarget {
  x: number;
  y: number;
  marginPx: number;
}

export interface AnchorResult {
  /** The anchor in the structure group's space; null only when the structure has no geometry. */
  local: Vector3 | null;
  state: AnchorState;
  marginPx: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
  /** False when the point is behind the camera or beyond its near/far planes. */
  inFront: boolean;
}

export interface ViewportSize {
  width: number;
  height: number;
}

/** A screen area in CSS pixels relative to the canvas. */
export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Which structure each coverage pixel shows, for a block of pixels. Pixel (col, row) of the block is coverage pixel
 * (x + col, y + row); its centre is at CSS ((x + col + 0.5) * scaleX, (y + row + 0.5) * scaleY).
 */
export interface CoverageMap {
  x: number;
  y: number;
  width: number;
  height: number;
  scaleX: number;
  scaleY: number;
  /** Structure id per pixel, row by row from the top-left; null where no structure is shown. */
  ids: readonly (string | null)[];
}

/** Produces the coverage map for (at least) the given screen area, as the scene looks right now. */
export type CoverageSource = (area: ScreenRect) => CoverageMap;

/**
 * Optional knowledge of a clipping plane (the left ventricle's cross-section, section.ts), which three.js rays ignore:
 * `resolve` turns a ray's sorted hits into what that pixel really shows, and `keep` says whether a surface point is
 * still drawn (anchors must not land on geometry the plane has removed).
 */
export interface ClipAwareness {
  resolve(hits: Intersection[], ray: Ray): Intersection | undefined;
  keep(world: Vector3): boolean;
  /**
   * The stretch of a ray in which something can be shown, or null when none of it can. When it is given, only the
   * nearest surface within it is looked for (rayTrees.ts); undefined: every hit is needed.
   */
  span?(ray: Ray): { near: number; far: number } | null | undefined;
}

/** Ring radii tried around a candidate, largest first. A candidate's margin is the largest ring that passes. */
export const RING_RADII_PX = [6, 3, 1.5, 0.75] as const;
/**
 * Smallest margin (CSS px) at which an anchor counts as clearly visible: the smallest ring the finder can measure.
 * A margin of 0 means the structure's deepest visible pixel touches an edge (everything visible of it is at most about
 * 2 px across) or that even the 0.75 px ring reaches something else. Either way the visible part is narrower than the
 * label's marker (8.5 px), which would cover it completely and appear to sit on whatever surrounds it.
 */
export const MIN_CLEAR_MARGIN_PX = RING_RADII_PX[RING_RADII_PX.length - 1];
const RING_DIRECTIONS = 8;
/** |cos| of the angle between the surface and the view ray below which a hit counts as grazing (about 72°). */
export const MIN_FACING = 0.3;
/** Most candidate pixels confirmed with a ray per search; they are the deepest-inside visible pixels. */
const MAX_CANDIDATES = 8;
/** Candidates this close to the canvas edge are treated as outside the view. */
const EDGE_INSET_PX = 2;
/** Padding (CSS px) around the structure's projected samples when asking for coverage. */
const COVERAGE_PAD_PX = 12;
/** How far (metres) a kept anchor may be from the surface its pixel actually shows. */
const SURFACE_TOLERANCE = 0.0005;

export const structureOf = (hit: Intersection | undefined): string | null =>
  (hit?.object.userData.structureId as string | undefined) ?? null;

export class AnchorFinder {
  private readonly raycaster = new Raycaster();
  private readonly ndc = new Vector2();

  constructor(
    private readonly camera: PerspectiveCamera,
    /** Root of everything that can be hit; its world matrices are refreshed before each search. */
    private readonly root: Object3D,
    private readonly pickables: () => readonly Object3D[],
    private readonly viewport: () => ViewportSize,
    private readonly coverage: CoverageSource,
    private readonly clip?: ClipAwareness
  ) {}

  /** Brings world matrices up to date, so rays see the scene exactly as it is now (lifts included). */
  sync(): void {
    this.root.updateMatrixWorld(true);
    this.camera.updateMatrixWorld();
  }

  /** The first thing under a canvas pixel, exactly as a click there would find it. Call sync() first. */
  hitAt(x: number, y: number): Intersection | undefined {
    const { width, height } = this.viewport();
    if (!width || !height) return undefined;
    this.ndc.set((x / width) * 2 - 1, -((y / height) * 2 - 1));
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const span = this.clip?.span ? this.clip.span(this.raycaster.ray) : undefined;
    if (span === null) return undefined;
    this.raycaster.near = span?.near ?? 0;
    this.raycaster.far = span?.far ?? Infinity;
    this.raycaster.firstHitOnly = span !== undefined;
    const hits = this.raycaster.intersectObjects(this.pickables() as Object3D[], false);
    return this.clip ? this.clip.resolve(hits, this.raycaster.ray) : hits[0];
  }

  /** sync() followed by hitAt(): for single picks such as clicks and hover. */
  pickAt(x: number, y: number): Intersection | undefined {
    this.sync();
    return this.hitAt(x, y);
  }

  project(world: Vector3): ScreenPoint {
    const { width, height } = this.viewport();
    const ndc = world.clone().project(this.camera);
    return { x: ((ndc.x + 1) / 2) * width, y: ((1 - ndc.y) / 2) * height, inFront: ndc.z > -1 && ndc.z < 1 };
  }

  /**
   * The largest ring radius (from RING_RADII_PX, at most `limit`) around (x, y) at which every sampled pixel shows the
   * structure, or 0 if even the smallest ring touches something else. Call sync() first.
   */
  marginAt(x: number, y: number, id: string, limit = Infinity): number {
    for (const radius of RING_RADII_PX) {
      if (radius > limit) continue;
      let all = true;
      for (let i = 0; i < RING_DIRECTIONS && all; i++) {
        const angle = (i / RING_DIRECTIONS) * Math.PI * 2;
        all = structureOf(this.hitAt(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius)) === id;
      }
      if (all) return radius;
    }
    return 0;
  }

  /** |cos| between the surface a ray hit and the ray: 1 face-on, 0 edge-on. Use right after hitAt(). */
  private facing(hit: Intersection): number {
    if (!hit.face) return 1;
    const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    return Math.abs(normal.dot(this.raycaster.ray.direction));
  }

  private inView(point: ScreenPoint): boolean {
    const { width, height } = this.viewport();
    return (
      point.inFront &&
      point.x >= EDGE_INSET_PX &&
      point.y >= EDGE_INSET_PX &&
      point.x <= width - EDGE_INSET_PX &&
      point.y <= height - EDGE_INSET_PX
    );
  }

  /**
   * Finds the most stable visible point of the structure: the visible pixel deepest inside the area the structure
   * covers on screen, confirmed by the click ray. The anchor is the surface point that ray hits, never a vertex that
   * might be behind it. No confirmed pixel means the structure is occluded; nothing inside the view means unavailable;
   * confirmed pixels that are all too thin to show (margin below MIN_CLEAR_MARGIN_PX) mean unclear.
   *
   * Preference among confirmed candidates (deepest first within each): facing the camera and clearly visible, then
   * grazing but clearly visible, then the unclear ones in the same order.
   */
  find(target: AnchorTarget): AnchorResult {
    if (!target.samples.length) return { local: null, state: "unavailable", marginPx: 0 };
    this.sync();
    const all = target.samples.map((sample) => target.group.localToWorld(sample.clone()));
    // Only points that are still drawn (a section plane may have removed part of the structure).
    const kept = this.clip ? all.filter((world) => this.clip!.keep(world)) : all;
    const worlds = kept.length ? kept : all;
    const centre = worlds.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(worlds.length);
    const toCamera = this.camera.position.clone().sub(centre).normalize();
    // Front-most samples first; used for the leader line when the structure is occluded or out of view.
    const ranked = worlds
      .map((world) => ({ world, score: world.clone().sub(centre).dot(toCamera), screen: this.project(world) }))
      .sort((a, b) => b.score - a.score);
    const inView = ranked.filter((c) => this.inView(c.screen));
    if (!inView.length) {
      return { local: target.group.worldToLocal(ranked[0].world.clone()), state: "unavailable", marginPx: 0 };
    }

    const { width, height } = this.viewport();
    const area: ScreenRect = {
      left: Math.max(0, Math.min(...inView.map((c) => c.screen.x)) - COVERAGE_PAD_PX),
      top: Math.max(0, Math.min(...inView.map((c) => c.screen.y)) - COVERAGE_PAD_PX),
      right: Math.min(width, Math.max(...inView.map((c) => c.screen.x)) + COVERAGE_PAD_PX),
      bottom: Math.min(height, Math.max(...inView.map((c) => c.screen.y)) + COVERAGE_PAD_PX),
    };
    // Confirm candidates with the click ray, and measure the margin around each one that is confirmed.
    const fallback: (AnchorResult | null)[] = [null, null, null]; // grazing+clear, facing+unclear, grazing+unclear
    for (const candidate of interiorPixels(this.coverage(area), target.id, MAX_CANDIDATES)) {
      const hit = this.hitAt(candidate.x, candidate.y);
      if (structureOf(hit) !== target.id) continue;
      const facing = this.facing(hit!) >= MIN_FACING;
      const result = this.confirmed(target, hit!, candidate.x, candidate.y, candidate.depth);
      if (facing && result.state === "visible") return result;
      const rank = result.state === "visible" ? 0 : facing ? 1 : 2;
      fallback[rank] ??= result;
    }
    const best = fallback.find((result) => result !== null);
    if (best) return best;
    return { local: target.group.worldToLocal(inView[0].world.clone()), state: "occluded", marginPx: 0 };
  }

  /** A pixel the click ray confirmed shows the structure: clearly visible if the margin around it is wide enough. */
  private confirmed(target: AnchorTarget, hit: Intersection, x: number, y: number, depth: number): AnchorResult {
    const local = target.group.worldToLocal(hit.point.clone());
    const marginPx = this.marginAt(x, y, target.id, depth);
    return { local, state: marginPx >= MIN_CLEAR_MARGIN_PX ? "visible" : "unclear", marginPx };
  }

  /**
   * Re-checks a kept anchor against the scene as it is now: is its pixel still showing this structure, at this very
   * surface point (not some other part in front of it), and how wide is the margin around it?
   */
  check(target: AnchorTarget, local: Vector3): { visible: boolean; marginPx: number } {
    this.sync();
    const world = target.group.localToWorld(local.clone());
    const screen = this.project(world);
    if (!this.inView(screen)) return { visible: false, marginPx: 0 };
    const hit = this.hitAt(screen.x, screen.y);
    if (structureOf(hit) !== target.id || hit!.point.distanceTo(world) > SURFACE_TOLERANCE) {
      return { visible: false, marginPx: 0 };
    }
    return { visible: true, marginPx: this.marginAt(screen.x, screen.y, target.id) };
  }

  /** Margin around an anchor that is already known to be visible (for example one the user clicked). */
  marginAround(target: AnchorTarget, local: Vector3): number {
    this.sync();
    const screen = this.project(target.group.localToWorld(local.clone()));
    return this.inView(screen) ? this.marginAt(screen.x, screen.y, target.id) : 0;
  }

  /**
   * The same surface point with the structure in its unselected position (every other structure already is): where it
   * is on screen, and the margin a click there would have with nothing selected (0 if that pixel shows something
   * else). The group is moved back only for these rays and restored before returning; nothing is rendered meanwhile.
   */
  atHome(target: AnchorTarget, local: Vector3): HomeTarget {
    const { group } = target;
    const lifted = group.position.clone();
    group.position.copy(target.home ?? new Vector3());
    try {
      this.sync();
      const screen = this.project(group.localToWorld(local.clone()));
      const shows = this.inView(screen) && structureOf(this.hitAt(screen.x, screen.y)) === target.id;
      return { x: screen.x, y: screen.y, marginPx: shows ? this.marginAt(screen.x, screen.y, target.id) : 0 };
    } finally {
      group.position.copy(lifted);
      this.sync();
    }
  }
}

/**
 * The pixels of `id` in a coverage map that lie deepest inside its visible area (largest distance to any pixel that
 * shows something else or lies outside the map), at most `max` of them and at least 1.5 px apart, deepest first.
 * Positions are CSS pixel centres; `depth` is that distance in CSS px.
 */
export function interiorPixels(
  map: CoverageMap,
  id: string,
  max: number
): { x: number; y: number; depth: number }[] {
  const { width: w, height: h, ids } = map;
  const dist = new Float32Array(w * h);
  let count = 0;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < w * h; i++) {
    if (ids[i] === id) {
      dist[i] = Infinity;
      count += 1;
      sumX += i % w;
      sumY += Math.floor(i / w);
    }
  }
  if (!count) return [];
  // Two-pass chamfer distance transform (steps 1 and sqrt 2); outside the map counts as "something else".
  const D = Math.SQRT2;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : dist[y * w + x]);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (dist[i] === 0) continue;
      dist[i] = Math.min(dist[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + D, at(x + 1, y - 1) + D);
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (dist[i] === 0) continue;
      dist[i] = Math.min(dist[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + D, at(x - 1, y + 1) + D);
    }
  }
  const cx = sumX / count;
  const cy = sumY / count;
  let deepest = 0;
  for (let i = 0; i < w * h; i++) deepest = Math.max(deepest, dist[i]);
  // Deepest first; among equally deep pixels, the one nearest the middle of the visible area (then scan order).
  const pool: number[] = [];
  for (let i = 0; i < w * h; i++) if (dist[i] > 0 && dist[i] >= deepest - 2) pool.push(i);
  const fromMiddle = (i: number) => (i % w - cx) ** 2 + (Math.floor(i / w) - cy) ** 2;
  pool.sort((a, b) => dist[b] - dist[a] || fromMiddle(a) - fromMiddle(b) || a - b);
  const scale = Math.min(map.scaleX, map.scaleY);
  const chosen: { x: number; y: number; depth: number }[] = [];
  for (const i of pool) {
    const col = i % w;
    const row = Math.floor(i / w);
    const x = (map.x + col + 0.5) * map.scaleX;
    const y = (map.y + row + 0.5) * map.scaleY;
    if (chosen.some((c) => Math.hypot(c.x - x, c.y - y) < 1.5)) continue;
    // A pixel at distance d has d - 1 whole pixels of the same structure between it and the nearest edge pixel.
    chosen.push({ x, y, depth: Math.max(0, dist[i] - 0.5) * scale });
    if (chosen.length >= max) break;
  }
  return chosen;
}

/**
 * The selected structure's anchor and its state. A new selection gets a provisional anchor straight away (the camera
 * may still be moving); settle() is called once the view is at rest and re-verifies it against the settled scene.
 * The state always comes from the search or check that produced the anchor, never from a default.
 */
export class SelectionAnchor {
  id: string | null = null;
  local: Vector3 | null = null;
  state: AnchorState = "unavailable";
  marginPx = 0;
  settled = false;
  /** For a settled visible anchor: the click target for this point with nothing selected (see AnchorFinder.atHome). */
  home: HomeTarget | null = null;
  /** True when the anchor is the point the user clicked; it is kept as long as it stays clearly visible. */
  private fromClick = false;
  /** True from a click until the next settle: the clicked point is shown as clicked, however thin it is. */
  private justClicked = false;

  constructor(private readonly finder: AnchorFinder) {}

  clear(): void {
    this.id = null;
    this.local = null;
    this.state = "unavailable";
    this.marginPx = 0;
    this.settled = false;
    this.home = null;
    this.fromClick = false;
    this.justClicked = false;
  }

  /** Selects a structure. `clickedWorld` is the surface point the user clicked, when selected on the model. */
  select(target: AnchorTarget, clickedWorld: Vector3 | null): void {
    this.id = target.id;
    this.settled = false;
    this.home = null;
    if (clickedWorld) {
      // The user's click is proof the structure shows at that pixel, so it is visible even if it is a thin sliver.
      this.local = target.group.worldToLocal(clickedWorld.clone());
      this.state = "visible";
      this.marginPx = this.finder.marginAround(target, this.local);
      this.fromClick = true;
      this.justClicked = true;
    } else {
      this.apply(this.finder.find(target));
    }
  }

  /** Re-verifies the anchor with the camera and every animation at rest. */
  settle(target: AnchorTarget): void {
    if (this.id !== target.id) return;
    const justClicked = this.justClicked;
    this.justClicked = false;
    this.settled = true;
    if (this.state === "visible" && this.local) {
      const { visible, marginPx } = this.finder.check(target, this.local);
      // Keep a still-visible anchor so the label does not jump: the point just clicked as long as it still shows the
      // structure; any other anchor only while it stays clearly visible and has not slid onto an unstable edge.
      const steady = marginPx >= Math.min(this.marginPx, RING_RADII_PX[2]) || this.fromClick;
      if (visible && (justClicked || (marginPx >= MIN_CLEAR_MARGIN_PX && steady))) {
        this.marginPx = marginPx;
        this.home = this.finder.atHome(target, this.local);
        return;
      }
    }
    this.apply(this.finder.find(target));
    this.home = this.state === "visible" && this.local ? this.finder.atHome(target, this.local) : null;
  }

  private apply(result: AnchorResult) {
    this.local = result.local;
    this.state = result.state;
    this.marginPx = result.marginPx;
    this.fromClick = false;
  }
}
