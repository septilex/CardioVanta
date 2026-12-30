import { MOTION_SCALES, PACE, Pacer } from "../src/lib/explorer/engine/pace";

const run = (pacer: Pacer, frames: number, ms: number) => {
  let scale = 1;
  for (let i = 0; i < frames; i++) scale = pacer.next(true, ms);
  return scale;
};

describe("the resolution of a moving heart", () => {
  it("stays full on a chip that keeps up, and steps down on one that does not", () => {
    expect(run(new Pacer(), 600, 16.7)).toBe(1);
    expect(run(new Pacer(), 600, 7)).toBe(1);
    expect(run(new Pacer(), PACE.frames * 4, 40)).toBe(MOTION_SCALES.at(-1));
  });

  it("is always full at rest", () => {
    const pacer = new Pacer();
    run(pacer, 100, 40);
    expect(pacer.next(false, 40)).toBe(1);
  });

  it("is not tipped by one long gap", () => {
    const pacer = new Pacer();
    run(pacer, 3, 16.7);
    pacer.next(true, 40);
    expect(run(pacer, 30, 16.7)).toBe(1);
  });

  it("comes back after a passing slowdown, even when the heart never stops beating", () => {
    const pacer = new Pacer();
    run(pacer, PACE.frames * 4, 40);
    expect(run(pacer, PACE.retryFrames * 2 + 40, 16.7)).toBe(1);
  });

  it("does not keep switching on a chip that manages only the lower resolution", () => {
    const pacer = new Pacer();
    let switches = 0;
    let last = 1;
    for (let i = 0; i < 6000; i++) {
      const scale = pacer.next(true, last === 1 ? 30 : 16.7);
      if (scale !== last) switches += 1;
      last = scale;
    }
    expect(switches).toBeLessThan(12);
  });
});
