/**
 * The camera director: every scripted camera move in the Heart Explorer (Reset view, entering and leaving Inspect)
 * goes through it, so they all ease the same way, can be interrupted, and cut instantly when reduced motion is on.
 *
 * Plain three.js math, no renderer: a pose is an orbit target plus a spherical offset of the camera from it, and a move
 * interpolates the target linearly and the offset in spherical coordinates (radius, polar angle, and the azimuth the
 * short way round), so the camera swings around the heart instead of cutting through it.
 *
 * Interruption: the engine calls cancel() when the user starts a drag, a wheel or a pinch, which leaves the camera
 * wherever the move had reached; starting a new move (Back pressed half-way into an inspection) begins from the
 * current pose, so every move is reversible from any point.
 */
import { Spherical, Vector3 } from "three";

export interface CameraPose {
  target: Vector3;
  spherical: Spherical;
}

export const DIRECTOR = {
  /** Reset view (unchanged from the explorer's earlier reset animation). */
  resetMs: 600,
  /** Entering and leaving Inspect: within the 450–700 ms the design strategy asks for. */
  inspectMs: 620,
  /**
   * Inspect framing: distance as a multiple of the one that just fits the structure's bounding sphere in the narrower
   * field of view. The sphere is loose around an elongated chamber, so a little under 1 fills the view without
   * clipping; the remaining margin leaves room for the label.
   */
  inspectFit: 0.92,
} as const;

/** Cubic ease-in-out, the curve the explorer's reset animation already used. */
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** The pose `k` of the way from `from` to `to` (k in 0–1, already eased). */
export function lerpPose(from: CameraPose, to: CameraPose, k: number): CameraPose {
  let dTheta = to.spherical.theta - from.spherical.theta;
  dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta));
  return {
    target: from.target.clone().lerp(to.target, k),
    spherical: new Spherical(
      from.spherical.radius + (to.spherical.radius - from.spherical.radius) * k,
      from.spherical.phi + (to.spherical.phi - from.spherical.phi) * k,
      from.spherical.theta + dTheta * k
    ),
  };
}

/** Distance at which a sphere of `radius` just fits the narrower field of view of a camera. */
export function fitDistance(radius: number, fovDeg: number, aspect: number): number {
  const halfV = ((fovDeg / 2) * Math.PI) / 180;
  const halfH = Math.atan(Math.tan(halfV) * Math.max(aspect, 0.1));
  return radius / Math.sin(Math.min(halfV, halfH));
}

/**
 * A pose that frames a sphere (centre, radius) from the given viewing direction (from the target toward the camera),
 * at `fit` times the distance that just fits it. Keeping the current direction means the camera recentres and moves
 * in or out without swinging the heart round, so the student keeps their bearings.
 */
export function framePose(
  centre: Vector3,
  radius: number,
  direction: Vector3,
  fovDeg: number,
  aspect: number,
  fit: number
): CameraPose {
  const dir = direction.lengthSq() > 0 ? direction.clone().normalize() : new Vector3(0, 0, 1);
  const distance = fitDistance(radius, fovDeg, aspect) * fit;
  return { target: centre.clone(), spherical: new Spherical().setFromVector3(dir.multiplyScalar(distance)) };
}

interface Move {
  from: CameraPose;
  to: CameraPose;
  start: number;
  duration: number;
}

export class CameraDirector {
  private move?: Move;

  /** True while a scripted move is in progress. */
  get active(): boolean {
    return this.move !== undefined;
  }

  /** Where the current move is heading, if one is in progress. */
  get destination(): CameraPose | undefined {
    return this.move?.to;
  }

  /**
   * Starts a move from `from` to `to`. With reduced motion (or a zero duration) there is no move: the destination is
   * returned for the caller to apply at once. Otherwise undefined, and step() drives the move.
   */
  start(from: CameraPose, to: CameraPose, now: number, duration: number, reducedMotion: boolean): CameraPose | undefined {
    if (reducedMotion || duration <= 0) {
      this.move = undefined;
      return clonePose(to);
    }
    this.move = { from: clonePose(from), to: clonePose(to), start: now, duration };
    return undefined;
  }

  /** The pose for time `now`, and whether the move has finished; undefined when no move is in progress. */
  step(now: number): { pose: CameraPose; done: boolean } | undefined {
    const move = this.move;
    if (!move) return undefined;
    const t = Math.min(Math.max((now - move.start) / move.duration, 0), 1);
    const pose = lerpPose(move.from, move.to, easeInOut(t));
    if (t >= 1) this.move = undefined;
    return { pose, done: t >= 1 };
  }

  /** The view changed shape: both ends of the move under way go to `factor` times their distance. */
  scale(factor: number): void {
    if (!this.move) return;
    this.move.from.spherical.radius *= factor;
    this.move.to.spherical.radius *= factor;
  }

  /** Stops the move where it is (the user took over the camera). */
  cancel(): void {
    this.move = undefined;
  }
}

export function clonePose(pose: CameraPose): CameraPose {
  return { target: pose.target.clone(), spherical: pose.spherical.clone() };
}
