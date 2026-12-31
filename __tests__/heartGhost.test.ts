/**
 * Inspect-mode ghosting: which structures fade, how far, and the material rules that keep the outline, the label and
 * picking working on the inspected structure.
 */
import { GHOST, ghostLook, ghostTarget, isInteractive } from '../src/lib/explorer/engine/ghost';
import { ANATOMY_V3_MANIFEST } from '../src/lib/explorer/manifest';

const LV = 'left-ventricle';

describe('ghosting', () => {
  it('fades every structure except the inspected one, and nothing outside an inspection', () => {
    const ids = ANATOMY_V3_MANIFEST.structures.map((s) => s.id);
    expect(ids.filter((id) => ghostTarget(id, LV) === 1)).toHaveLength(ids.length - 1);
    expect(ghostTarget(LV, LV)).toBe(0);
    for (const id of ids) expect(ghostTarget(id, null)).toBe(0);
  });

  it('fades to about 15% opacity', () => {
    expect(GHOST.opacity).toBeCloseTo(0.15, 5);
    expect(ghostLook(1).opacity).toBeCloseTo(0.15, 5);
  });

  it('leaves a solid structure exactly as it was (double-sided, opaque, casting shadows)', () => {
    const solid = { opacity: 1, transparent: false, depthWrite: true, castShadow: true, doubleSided: true };
    expect(ghostLook(0)).toEqual(solid);
    expect(ghostLook(0, true)).toEqual(solid);
    expect(ghostLook(-0.2)).toEqual(solid);
  });

  it('fades consistently wound structures as one outer shell, and keeps both faces of the others', () => {
    // Chambers and great vessels (winding checked): front faces only, so inner walls do not stack into a veil.
    expect(ghostLook(1, true).doubleSided).toBe(false);
    expect(ghostLook(0.4, true).doubleSided).toBe(false);
    // Coronary arteries and cardiac veins (part of the left coronary artery is wound inward): nothing may vanish.
    expect(ghostLook(1, false).doubleSided).toBe(true);
    expect(ghostLook(1).doubleSided).toBe(true);
  });

  it('never writes depth once fading has begun, so the outline and label still see the inspected structure', () => {
    for (const a of [0.001, 0.1, 0.5, 0.9, 1, 1.4]) {
      const look = ghostLook(a);
      expect(look.depthWrite).toBe(false);
      expect(look.transparent).toBe(true);
    }
  });

  it('fades opacity monotonically with the ghost amount', () => {
    let previous = 1;
    for (let a = 0; a <= 1.0001; a += 0.05) {
      const { opacity } = ghostLook(a);
      expect(opacity).toBeLessThanOrEqual(previous + 1e-12);
      expect(opacity).toBeGreaterThanOrEqual(GHOST.opacity - 1e-12);
      previous = opacity;
    }
  });

  it('stops casting shadows once mostly faded', () => {
    expect(ghostLook(0.3).castShadow).toBe(true);
    expect(ghostLook(GHOST.shadowOffAbove).castShadow).toBe(true);
    expect(ghostLook(0.75).castShadow).toBe(false);
    expect(ghostLook(1).castShadow).toBe(false);
  });

  it('keeps only the inspected structure pickable and in the label coverage while inspecting', () => {
    expect(isInteractive(LV, LV)).toBe(true);
    expect(isInteractive('right-ventricle', LV)).toBe(false);
    expect(isInteractive('right-ventricle', null)).toBe(true);
    expect(isInteractive(LV, null)).toBe(true);
  });
});
