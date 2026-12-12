/**
 * The camera director: framing, easing, the short way round, interruption, reversal and reduced motion.
 */
import { Spherical, Vector3 } from 'three';
import {
  CameraDirector,
  DIRECTOR,
  easeInOut,
  fitDistance,
  framePose,
  lerpPose,
  type CameraPose,
} from '../src/lib/explorer/engine/cameraDirector';

const pose = (target: [number, number, number], radius: number, phi: number, theta: number): CameraPose => ({
  target: new Vector3(...target),
  spherical: new Spherical(radius, phi, theta),
});
const cameraPosition = (p: CameraPose) => new Vector3().setFromSpherical(p.spherical).add(p.target);

describe('camera director', () => {
  it('keeps transitions inside the 450–700 ms the design asks for', () => {
    expect(DIRECTOR.inspectMs).toBeGreaterThanOrEqual(450);
    expect(DIRECTOR.inspectMs).toBeLessThanOrEqual(700);
    expect(DIRECTOR.resetMs).toBe(600);
  });

  it('eases in and out, starting and ending at rest', () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBeCloseTo(0.5, 10);
    expect(easeInOut(0.05)).toBeLessThan(0.05);
    expect(easeInOut(0.95)).toBeGreaterThan(0.95);
  });

  it('fits a sphere in the narrower field of view', () => {
    const d = fitDistance(0.05, 30, 1.5);
    expect(d).toBeCloseTo(0.05 / Math.sin((15 * Math.PI) / 180), 10);
    // Portrait: the horizontal field is the narrow one, so the camera moves further out.
    expect(fitDistance(0.05, 30, 0.5)).toBeGreaterThan(d);
  });

  it('frames a structure from the current viewing direction, centred on it', () => {
    const centre = new Vector3(0.024, -0.012, 0.004);
    const direction = new Vector3(0.3, 0.2, 1);
    const framed = framePose(centre, 0.055, direction, 30, 1.6, DIRECTOR.inspectFit);
    expect(framed.target.distanceTo(centre)).toBe(0);
    const offset = new Vector3().setFromSpherical(framed.spherical);
    expect(offset.clone().normalize().angleTo(direction)).toBeLessThan(1e-9);
    expect(offset.length()).toBeCloseTo(fitDistance(0.055, 30, 1.6) * DIRECTOR.inspectFit, 10);
    // The bounding sphere is loose around an elongated chamber, so the fit factor lets it overfill the view a little,
    // and only a little (under 10% of the half field of view).
    const halfFov = (15 * Math.PI) / 180;
    const angularRadius = Math.asin(0.055 / offset.length());
    expect(angularRadius).toBeGreaterThan(halfFov * 0.95);
    expect(angularRadius).toBeLessThan(halfFov * 1.1);
  });

  it('interpolates target and distance, and turns the short way round', () => {
    const from = pose([0, 0, 0], 0.4, 1.2, Math.PI - 0.1);
    const to = pose([0.02, -0.01, 0.004], 0.2, 1.4, -Math.PI + 0.1);
    const half = lerpPose(from, to, 0.5);
    expect(half.target.x).toBeCloseTo(0.01, 12);
    expect(half.spherical.radius).toBeCloseTo(0.3, 12);
    expect(half.spherical.phi).toBeCloseTo(1.3, 12);
    // 0.2 rad apart across ±π: half-way is at ±π, not at 0.
    expect(Math.abs(Math.cos(half.spherical.theta) + 1)).toBeLessThan(1e-9);
    expect(cameraPosition(lerpPose(from, to, 1)).distanceTo(cameraPosition(to))).toBeLessThan(1e-12);
  });

  it('drives a move frame by frame to exactly the destination, then stops', () => {
    const director = new CameraDirector();
    const from = pose([0, 0, 0], 0.4, 1.3, 0.1);
    const to = pose([0.02, 0, 0], 0.2, 1.3, 0.1);
    expect(director.start(from, to, 1000, DIRECTOR.inspectMs, false)).toBeUndefined();
    expect(director.active).toBe(true);
    const radii: number[] = [];
    let last;
    for (let t = 1000; t <= 1000 + DIRECTOR.inspectMs + 40; t += 16) {
      last = director.step(t);
      if (!last) break;
      radii.push(last.pose.spherical.radius);
      if (last.done) break;
    }
    expect(last!.done).toBe(true);
    expect(last!.pose.target.distanceTo(to.target)).toBeLessThan(1e-12);
    expect(last!.pose.spherical.radius).toBeCloseTo(0.2, 12);
    for (let i = 1; i < radii.length; i++) expect(radii[i]).toBeLessThanOrEqual(radii[i - 1] + 1e-12);
    expect(director.active).toBe(false);
    expect(director.step(5000)).toBeUndefined();
  });

  it('does not alias the poses it was given', () => {
    const director = new CameraDirector();
    const from = pose([0, 0, 0], 0.4, 1.3, 0.1);
    const to = pose([0.02, 0, 0], 0.2, 1.3, 0.1);
    director.start(from, to, 0, 600, false);
    to.target.set(9, 9, 9);
    expect(director.step(600)!.pose.target.x).toBeCloseTo(0.02, 12);
  });

  it('stops where it is when the user takes over the camera', () => {
    const director = new CameraDirector();
    director.start(pose([0, 0, 0], 0.4, 1.3, 0), pose([0.02, 0, 0], 0.2, 1.3, 0), 0, 600, false);
    const mid = director.step(300)!;
    expect(mid.done).toBe(false);
    director.cancel();
    expect(director.active).toBe(false);
    expect(director.step(400)).toBeUndefined();
  });

  it('reverses from wherever an interrupted move had reached', () => {
    const director = new CameraDirector();
    const whole = pose([0, 0, 0], 0.4, 1.3, 0);
    const lv = pose([0.02, 0, 0], 0.2, 1.3, 0);
    director.start(whole, lv, 0, 600, false);
    const mid = director.step(200)!.pose;
    // Back pressed a third of the way in: the return starts from the current pose, not from the LV framing.
    director.start(mid, whole, 200, 600, false);
    const first = director.step(216)!.pose;
    expect(first.target.distanceTo(mid.target)).toBeLessThan(0.001);
    const end = director.step(800)!;
    expect(end.done).toBe(true);
    expect(end.pose.target.distanceTo(whole.target)).toBeLessThan(1e-12);
    expect(end.pose.spherical.radius).toBeCloseTo(0.4, 12);
  });

  it('cuts straight to the destination with reduced motion', () => {
    const director = new CameraDirector();
    const to = pose([0.02, 0, 0], 0.2, 1.3, 0.4);
    const cut = director.start(pose([0, 0, 0], 0.4, 1.3, 0), to, 0, 600, true);
    expect(cut).toBeDefined();
    expect(cameraPosition(cut!).distanceTo(cameraPosition(to))).toBeLessThan(1e-12);
    expect(director.active).toBe(false);
    expect(director.step(10)).toBeUndefined();
  });
});
