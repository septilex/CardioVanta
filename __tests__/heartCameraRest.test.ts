/**
 * Camera rest detection with the real OrbitControls (three/addons), driven frame by frame with chosen frame times.
 */
import { PerspectiveCamera } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CameraRestTracker, dampingForElapsed, REFERENCE_FRAME_MS } from '../src/lib/explorer/engine/cameraRest';

const PIXELS_PER_RADIAN = 620 / 2 / Math.tan((15 * Math.PI) / 180);

function setUp(damping = true) {
  const camera = new PerspectiveCamera(30, 936 / 620, 0.001, 10);
  camera.position.set(0, 0, 0.42);
  const controls = new OrbitControls(camera, document.createElement('div'));
  controls.enableDamping = damping;
  controls.dampingFactor = 0.12;
  controls.update();
  return { camera, controls, tracker: new CameraRestTracker(controls, 0.12) };
}

const azimuth = (camera: PerspectiveCamera) => Math.atan2(camera.position.x, camera.position.z);

/** Steps frames of `frameMs` until rest; returns the elapsed time and how many frames reported motion. */
function runToRest(tracker: CameraRestTracker, frameMs: number) {
  let elapsed = 0;
  for (let i = 0; i < 5000; i++) {
    elapsed += frameMs;
    if (tracker.step(frameMs, false, PIXELS_PER_RADIAN) === 'rest') return elapsed;
  }
  throw new Error('the camera never came to rest');
}

describe('camera rest', () => {
  it('scales damping by elapsed time, matching the 60 fps per-frame factor', () => {
    expect(dampingForElapsed(0.12, REFERENCE_FRAME_MS)).toBeCloseTo(0.12, 12);
    // Two half-length frames remove exactly as much as one full frame.
    const half = dampingForElapsed(0.12, REFERENCE_FRAME_MS / 2);
    expect(1 - (1 - half) ** 2).toBeCloseTo(0.12, 12);
    expect(dampingForElapsed(0.12, 0)).toBe(0);
  });

  it('documents the Phase 2A defect: plain OrbitControls stop reporting change with motion still pending', () => {
    const { camera, controls } = setUp();
    controls.rotateLeft(-Math.PI / 2);
    let frames = 0;
    while (controls.update() && frames < 1000) frames += 1;
    const stopped = camera.position.clone();
    // Nothing is reported any more, yet the next update (for example a selection animation frame) still moves it.
    controls.update();
    expect(camera.position.distanceTo(stopped)).toBeGreaterThan(1e-5);
  });

  it('reports motion that has not settled yet as moving, short of the final pose', () => {
    const { camera, controls, tracker } = setUp();
    controls.rotateLeft(-Math.PI / 2);
    for (let i = 0; i < 20; i++) expect(tracker.step(16, false, PIXELS_PER_RADIAN)).toBe('moving');
    expect(azimuth(camera)).toBeGreaterThan(0.5);
    expect(azimuth(camera)).toBeLessThan(Math.PI / 2 - 0.01);
  });

  it('comes to rest exactly at the requested pose, with nothing left to drift afterwards', () => {
    const { camera, controls, tracker } = setUp();
    controls.rotateLeft(-Math.PI / 2);
    runToRest(tracker, 16);
    expect(azimuth(camera)).toBeCloseTo(Math.PI / 2, 10);
    const atRest = camera.position.clone();
    for (let i = 0; i < 10; i++) controls.update();
    expect(camera.position.distanceTo(atRest)).toBeLessThan(1e-12);
    expect(tracker.step(16, false, PIXELS_PER_RADIAN)).toBe('rest');
  });

  it('moves and settles the same way at 140 fps and at 20 fps', () => {
    const fast = setUp();
    const slow = setUp();
    fast.controls.rotateLeft(-Math.PI / 2);
    slow.controls.rotateLeft(-Math.PI / 2);
    // 350 ms is 50 frames of 7 ms and 7 frames of 50 ms.
    for (let i = 0; i < 50; i++) fast.tracker.step(7, false, PIXELS_PER_RADIAN);
    for (let i = 0; i < 7; i++) slow.tracker.step(50, false, PIXELS_PER_RADIAN);
    expect(azimuth(fast.camera)).toBeCloseTo(azimuth(slow.camera), 9);
    const fastRest = 350 + runToRest(fast.tracker, 7);
    const slowRest = 350 + runToRest(slow.tracker, 50);
    expect(Math.abs(fastRest - slowRest)).toBeLessThanOrEqual(50);
    expect(fast.camera.position.distanceTo(slow.camera.position)).toBeLessThan(1e-12);
  });

  it('does not report rest while a drag is held, and settles at once without damping', () => {
    const { tracker } = setUp();
    expect(tracker.step(16, true, PIXELS_PER_RADIAN)).toBe('held');
    expect(tracker.step(16, false, PIXELS_PER_RADIAN)).toBe('rest');
    const reduced = setUp(false);
    reduced.controls.rotateLeft(-Math.PI / 2); // without damping the whole turn is applied immediately
    expect(azimuth(reduced.camera)).toBeCloseTo(Math.PI / 2, 10);
    expect(reduced.tracker.step(16, false, PIXELS_PER_RADIAN)).toBe('rest');
  });
});
