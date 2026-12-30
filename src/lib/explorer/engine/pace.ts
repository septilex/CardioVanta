/**
 * A graphics chip that cannot keep up draws a moving heart at a lower resolution: one step lower whenever the last
 * `frames` frames took longer than `slowMs` on average. A step is won back after a movement faster than `fastMs`, or,
 * because a beating heart may never stop, by trying it again after a calm spell. Each failed try doubles the wait, so
 * a slow chip does not keep switching. A heart at rest is always drawn at full resolution.
 */
export const MOTION_SCALES = [1, 0.75, 0.55] as const;
export const PACE = { frames: 8, slowMs: 20, fastMs: 9, calmMs: 17.6, retryFrames: 240 } as const;

export class Pacer {
  step = 0;
  private moving = false;
  private ms = 0;
  private frames = 0;
  private average: number = PACE.slowMs;
  private calm = 0;
  private wait: number = PACE.retryFrames;
  /** Frames since a step was won back; a slow average soon after means that it was too much. */
  private sinceTry = Infinity;

  /** Called before each frame with the time since the last one; returns the resolution scale to draw at. */
  next(moving: boolean, frameMs: number): number {
    if (moving && this.moving && frameMs > 0) {
      // One long gap (other work, not the speed of the drawing) counts as 100 ms at most: alone it does not tip the average.
      this.ms += Math.min(frameMs, 100);
      this.frames += 1;
      this.sinceTry += 1;
      if (this.frames === PACE.frames) this.judge();
    }
    if (moving !== this.moving) {
      if (moving && this.average < PACE.fastMs) this.step = Math.max(this.step - 1, 0);
      this.ms = this.frames = 0;
      this.moving = moving;
    }
    return moving ? MOTION_SCALES[this.step] : 1;
  }

  private judge() {
    this.average = this.ms / PACE.frames;
    this.ms = this.frames = 0;
    if (this.average > PACE.slowMs) {
      if (this.sinceTry < PACE.frames * 6) this.wait *= 2;
      this.sinceTry = Infinity;
      this.calm = 0;
      this.step = Math.min(this.step + 1, MOTION_SCALES.length - 1);
      return;
    }
    this.calm = this.average <= PACE.calmMs ? this.calm + PACE.frames : 0;
    if (this.step > 0 && this.calm >= this.wait) {
      this.step -= 1;
      this.calm = 0;
      this.sinceTry = 0;
    }
  }
}
