/**
 * Frame-rate independent damping and a real "camera at rest" signal for OrbitControls.
 *
 * OrbitControls damps per update() call: each call applies `dampingFactor` of the pending rotation/pan and keeps the
 * rest, so the motion's duration depends on the frame rate. It also stops reporting changes while a small amount of
 * motion is still pending, and silently applies that remainder on whatever update() comes next. This tracker scales the
 * damping factor by the time each frame actually took, decides rest from the motion that is left (not from a timer),
 * and on rest applies the negligible remainder at once so nothing is left to drift later.
 */
import { Vector3, type Camera } from "three";

export const REFERENCE_FRAME_MS = 1000 / 60;

/**
 * The damping factor for a frame that took `elapsedMs`, such that the share of motion removed per second is the same
 * as `perFrame` at 60 fps, whatever the real frame rate.
 */
export function dampingForElapsed(perFrame: number, elapsedMs: number): number {
  const frames = Math.max(elapsedMs, 0) / REFERENCE_FRAME_MS;
  return 1 - Math.pow(1 - perFrame, frames);
}

/** The subset of OrbitControls the tracker uses. */
export interface DampedControls {
  enableDamping: boolean;
  dampingFactor: number;
  readonly target: Vector3;
  readonly object: Camera;
  update(deltaTime?: number | null): boolean;
}

/**
 * - moving: the camera moved this frame or still has motion to come;
 * - held: the user is holding a drag still; nothing moves, but the gesture is not over;
 * - rest: no motion left and no gesture in progress.
 */
export type CameraMotion = "moving" | "held" | "rest";

/**
 * On-screen speed (CSS px per 60 fps frame) below which the camera counts as still, and motion still to come (CSS px)
 * below which it is negligible and applied at once.
 */
export const STILL_PX = 0.02;
export const REMAINING_PX = 0.1;

export class CameraRestTracker {
  private readonly position = new Vector3();
  private readonly target = new Vector3();

  constructor(
    private readonly controls: DampedControls,
    private readonly baseDamping: number
  ) {}

  /**
   * Advances the controls by one frame that took `elapsedMs` and reports whether the camera is still moving.
   * `pixelsPerRadian` converts angular motion to on-screen pixels (viewport height / 2 / tan(fov / 2)).
   */
  step(elapsedMs: number, interacting: boolean, pixelsPerRadian: number): CameraMotion {
    const controls = this.controls;
    const damping = controls.enableDamping;
    const elapsed = Math.max(elapsedMs, 1);
    const factor = damping ? dampingForElapsed(this.baseDamping, elapsed) : 1;
    this.position.copy(controls.object.position);
    this.target.copy(controls.target);
    controls.dampingFactor = damping ? factor : this.baseDamping;
    controls.update();
    // Input handlers between frames call update() themselves; they use the base factor.
    controls.dampingFactor = this.baseDamping;

    const distance = Math.max(controls.object.position.distanceTo(controls.target), 1e-9);
    // Motion as an angle seen from the target, which is what moves the model on screen.
    const moved =
      (this.position.distanceTo(controls.object.position) + this.target.distanceTo(controls.target)) / distance;
    // Each damped step removes `factor` of what is pending, so what is still pending is moved * (1 - factor) / factor.
    const pending = damping && factor < 1 ? (moved * (1 - factor)) / factor : 0;
    // Speed per 60 fps frame, so the test means the same at any frame rate.
    const speed = (moved * REFERENCE_FRAME_MS) / elapsed;
    if (speed * pixelsPerRadian > STILL_PX || pending * pixelsPerRadian > REMAINING_PX) return "moving";
    if (interacting) return "held";
    this.flush();
    return "rest";
  }

  /** Applies whatever damped motion is still pending in one step, leaving none behind. */
  flush(): void {
    const controls = this.controls;
    if (!controls.enableDamping) return;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
  }
}
