/**
 * The selection look (selection.ts): the outline's size and placement helpers, the dimmed colours of non-selected
 * structures, and how the engine and the outline renderer (outline.ts) are wired. The rendered outline itself (its
 * visibility, width, occlusion and clearing on a real GPU) is checked in the browser by hand; the engine is unchanged since.
 */
import fs from 'fs';
import path from 'path';
import { PALETTE } from '../src/lib/explorer/engine/palette';
import {
  SELECTION,
  dimmedLinear,
  outlineColour,
  outlineRadiusPx,
  outlineRect,
  outlineWidthPx,
} from '../src/lib/explorer/engine/selection';

const read = (file: string) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const engine = read('src/lib/explorer/engine/HeartViewerEngine.ts');
const outline = read('src/lib/explorer/engine/outline.ts');
const slice = (source: string, from: string, to: string) => {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start + from.length);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
};

// ─── Colour science helpers (sRGB ↔ linear ↔ CIELAB, CIEDE2000) ───

type RGB = [number, number, number];
const hexToSrgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as RGB;
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linearOf = (hex: string) => hexToSrgb(hex).map(toLinear) as RGB;

function labOfLinear([r, g, b]: RGB): RGB {
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
const chroma = (lab: RGB) => Math.hypot(lab[1], lab[2]);
const hueDeg = (lab: RGB) => ((Math.atan2(lab[2], lab[1]) * 180) / Math.PI + 360) % 360;

function deltaE2000(lab1: RGB, lab2: RGB): number {
  const [L1, a1, b1] = lab1;
  const [L2, a2, b2] = lab2;
  const rad = Math.PI / 180;
  const Cb = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)));
  const a1p = a1 * (1 + G);
  const a2p = a2 * (1 + G);
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  const h1p = ((Math.atan2(b1, a1p) / rad) + 360) % 360;
  const h2p = ((Math.atan2(b2, a2p) / rad) + 360) % 360;
  let dh = h2p - h1p;
  if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360;
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dh / 2) * rad);
  const Lbp = (L1 + L2) / 2;
  const Cbp = (C1p + C2p) / 2;
  const hbp = Math.abs(h1p - h2p) <= 180 ? (h1p + h2p) / 2 : (h1p + h2p + 360) / 2;
  const T =
    1 - 0.17 * Math.cos((hbp - 30) * rad) + 0.24 * Math.cos(2 * hbp * rad) + 0.32 * Math.cos((3 * hbp + 6) * rad) -
    0.2 * Math.cos((4 * hbp - 63) * rad);
  const SL = 1 + (0.015 * (Lbp - 50) ** 2) / Math.sqrt(20 + (Lbp - 50) ** 2);
  const SC = 1 + 0.045 * Cbp;
  const SH = 1 + 0.015 * Cbp * T;
  const RT = -2 * Math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hbp - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dLp / SL) ** 2 + (dCp / SC) ** 2 + (dHp / SH) ** 2 + RT * (dCp / SC) * (dHp / SH));
}

const base = (hex: string) => labOfLinear(linearOf(hex));
const dimmed = (hex: string) => labOfLinear(dimmedLinear(linearOf(hex)));

/** The dimmed colour before this change (HSL saturation × 0.35, lightness × 0.72), for comparison. */
function previousMuted(hex: string): RGB {
  const [r, g, b] = hexToSrgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  const s2 = s * 0.35;
  const l2 = l * 0.72;
  const c = (1 - Math.abs(2 * l2 - 1)) * s2;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l2 - c / 2;
  const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return labOfLinear([r1 + m, g1 + m, b1 + m].map(toLinear) as RGB);
}

const CHAMBERS = Object.values(PALETTE.chamber);
const THIN = { coronaryArtery: PALETTE.coronaryArtery, cardiacVein: PALETTE.cardiacVein };
const ALL = [...CHAMBERS, PALETTE.systemicArtery, PALETTE.pulmonaryVein, PALETTE.deoxygenatedVessel, ...Object.values(THIN)];

// ─── Outline geometry ───

describe('selection outline size', () => {
  it('has the same apparent width (about 1.75 CSS px) at every pixel ratio', () => {
    expect(SELECTION.outline.widthCssPx).toBeGreaterThanOrEqual(1.5);
    expect(SELECTION.outline.widthCssPx).toBeLessThanOrEqual(2);
    for (const ratio of [1, 1.25, 1.5, 2]) {
      expect(outlineWidthPx(ratio) / ratio).toBeCloseTo(SELECTION.outline.widthCssPx, 10);
    }
  });

  it('searches far enough for the full line and its anti-aliased edge, within the shader loop bound', () => {
    for (const ratio of [1, 1.25, 1.5, 2]) {
      const radius = outlineRadiusPx(ratio);
      expect(Number.isInteger(radius)).toBe(true);
      expect(radius).toBeGreaterThanOrEqual(outlineWidthPx(ratio) + 1);
      expect(radius).toBeLessThanOrEqual(SELECTION.outline.maxRadiusPx);
    }
  });

  it('is a light warm neutral, not a saturated or glowing colour', () => {
    const [r, g, b] = outlineColour();
    const lab = labOfLinear([r, g, b].map(toLinear) as RGB);
    expect(lab[0]).toBeGreaterThan(85); // light
    expect(chroma(lab)).toBeLessThan(12); // nearly neutral
    expect(r).toBeGreaterThanOrEqual(g); // warm: red ≥ green ≥ blue
    expect(g).toBeGreaterThanOrEqual(b);
    expect(SELECTION.outline.opacity).toBeLessThanOrEqual(1);
  });

  it('is a pale warm line, about 2 px wide and smoothed on the light page, with only a slight tint', () => {
    expect(SELECTION.lightColour).toEqual([255, 206, 164]);
    const width = SELECTION.outline.widthCssPx * SELECTION.lightWidth;
    expect(width).toBeCloseTo(2, 0);
    // The blurred mask tells distances apart only up to about 1.25 standard deviations; the line must end before that.
    expect(SELECTION.lightSmoothing * 1.25).toBeGreaterThan(width / 2 + 1);
    expect(Math.max(...SELECTION.lightGlow)).toBeLessThan(0.1);
  });
});

describe('outline rectangle (zoom and viewport)', () => {
  it('covers the whole buffer when part of the structure is behind the camera', () => {
    expect(outlineRect(null, 800, 600, 4)).toEqual({ x0: 0, y0: 0, x1: 800, y1: 600 });
  });

  it('maps device coordinates to buffer pixels, rows from the bottom, grown by the padding', () => {
    expect(outlineRect({ minX: -0.5, minY: -0.5, maxX: 0.5, maxY: 0 }, 800, 600, 4)).toEqual({ x0: 196, y0: 146, x1: 604, y1: 304 });
  });

  it('scales with the projected size of the structure, so it follows zoom', () => {
    const near = outlineRect({ minX: -0.8, minY: -0.8, maxX: 0.8, maxY: 0.8 }, 1000, 1000, 5)!;
    const far = outlineRect({ minX: -0.1, minY: -0.1, maxX: 0.1, maxY: 0.1 }, 1000, 1000, 5)!;
    expect(near.x1 - near.x0).toBeGreaterThan(far.x1 - far.x0);
    expect(far.x1 - far.x0).toBe(110); // 100 px structure + 5 px each side
  });

  it('is clipped to the buffer, and empty when the structure is off screen', () => {
    expect(outlineRect({ minX: 0.5, minY: -2, maxX: 3, maxY: 0.5 }, 400, 400, 6)).toEqual({ x0: 294, y0: 0, x1: 400, y1: 306 });
    expect(outlineRect({ minX: 1.2, minY: 0, maxX: 2, maxY: 0.5 }, 400, 400, 6)).toBeNull();
  });
});

// ─── Dimming ───

describe('dimmed colours of non-selected structures', () => {
  it('are darker but keep their hue and most of their chroma (quieter, not grey)', () => {
    for (const hex of ALL) {
      const before = base(hex);
      const after = dimmed(hex);
      expect(before[0] - after[0]).toBeGreaterThan(6); // L* lower
      expect(before[0] - after[0]).toBeLessThan(16);
      expect(chroma(after) / chroma(before)).toBeGreaterThan(0.55);
      const dh = Math.abs(((hueDeg(after) - hueDeg(before) + 540) % 360) - 180);
      expect(dh).toBeLessThan(5);
      // The previous mute kept about a quarter of the chroma (the muddy, mauve look); the new one keeps far more.
      expect(chroma(after)).toBeGreaterThan(chroma(previousMuted(hex)) * 1.8);
    }
  });

  it('keep the four chambers distinguishable and in the same lightness order', () => {
    const order = (lab: (h: string) => RGB) => [...CHAMBERS].sort((a, b) => lab(b)[0] - lab(a)[0]);
    expect(order(dimmed)).toEqual(order(base));
    for (let i = 0; i < CHAMBERS.length; i++) {
      for (let j = i + 1; j < CHAMBERS.length; j++) {
        const de = deltaE2000(dimmed(CHAMBERS[i]), dimmed(CHAMBERS[j]));
        expect(de).toBeGreaterThan(1.5);
        // Lower lightness compresses colour differences, so dimmed chambers sit closer than undimmed ones; the new
        // dimming must be no worse than the old one (0.1 ΔE00 is far below a visible difference).
        expect(de).toBeGreaterThanOrEqual(deltaE2000(previousMuted(CHAMBERS[i]), previousMuted(CHAMBERS[j])) - 0.1);
      }
    }
  });

  it('keep coronary arteries and cardiac veins distinct from the chambers and from each other', () => {
    for (const hex of Object.values(THIN)) {
      for (const chamber of CHAMBERS) {
        const de = deltaE2000(dimmed(hex), dimmed(chamber));
        expect(de).toBeGreaterThan(8);
        expect(de).toBeGreaterThan(deltaE2000(previousMuted(hex), previousMuted(chamber)));
      }
    }
    expect(deltaE2000(dimmed(THIN.coronaryArtery), dimmed(THIN.cardiacVein))).toBeGreaterThan(25);
  });

  it('leave the selected structure in its own palette colour', () => {
    // No glow or tint on the selected structure: the only colour change in stepParts is toward `muted` by `dimmed`.
    const step = slice(engine, 'private stepParts(', 'private resize(');
    expect(step).toContain('part.material.color.copy(part.base).lerp(part.muted, part.dimmed);');
    // No added light on the dark stage; the light page warms the selected structure, and only there.
    expect(engine.match(/emissive/g)).toHaveLength(1);
    expect(engine).toMatch(/if \(this\.options\.stage === "light"\) part\.material\.emissive/);
    expect(engine).toContain('new Color().setRGB(...dimmedLinear([base.r, base.g, base.b], this.options.stage === "light" ? SELECTION.dimLight : SELECTION.dim), LinearSRGBColorSpace)');
    expect(engine).not.toMatch(/setHSL\(/);
  });
});

// ─── Wiring ───

describe('outline wiring', () => {
  it('draws the outline right after the main render, every frame that renders', () => {
    expect(slice(engine, 'private renderFrame(', 'locate(ids')).toContain('this.draw();');
    const draw = slice(engine, 'private draw() {', '\n  }');
    expect(draw).toMatch(/this\.renderer!\.render\(this\.scene, this\.camera\);\s*this\.renderOutline\(\);/);
  });

  it('outlines only the selected structure (or the one fading out), from its own ID material', () => {
    const draw = slice(engine, 'private renderOutline(', 'private outlinedPart(');
    expect(draw).toContain('part.group, part.idMaterial');
    const pick = slice(engine, 'private outlinedPart(', 'private projectedBounds(');
    expect(pick).toContain('this.parts.get(this.selectedId)');
    // The mask pass renders the selected group alone: one extra draw per mesh of that structure, not per structure.
    expect(outline).toContain('renderer.render(group, camera);');
    expect(outline).not.toMatch(/parts|structures/);
  });

  it('hides the line behind nearer structures and never draws inside the selected one', () => {
    // Depth of the selected surface next to the line pixel, moved toward the camera by the tolerance in view space
    // (window depth d = f/(f−n)·(1 − n/z) for a perspective camera), then written for the depth test.
    expect(outline).toContain('float depth = texelFetch(uMaskDepth, nearest, 0).r;');
    expect(outline).toContain('float z = uNear * uFar / (uFar - depth * (uFar - uNear));');
    expect(outline).toContain('z = max(uNear, z - uTolerance);');
    expect(outline).toContain('gl_FragDepth = uFar / (uFar - uNear) * (1.0 - uNear / z);');
    expect(outline).toMatch(/u\.uNear\.value = camera\.near;\s*u\.uFar\.value = camera\.far;\s*u\.uTolerance\.value = tolerance;/);
    expect(outline).toMatch(/if \(best < 0\.5 \|\| best >= reach \* reach\) discard;/);
    const column = slice(outline, 'this.columnMaterial = new ShaderMaterial({', 'this.quad = new Mesh');
    expect(column).toContain('depthTest: true');
    expect(column).toContain('depthWrite: false');
    expect(column).toContain('premultipliedAlpha: true');
    // The composite must not clear the frame it draws onto.
    expect(outline).toMatch(/renderer\.autoClear = false;\s*renderer\.setRenderTarget\(previousTarget\);\s*renderer\.render\(this\.quadScene, camera\);/);
  });

  it('keeps the depth tolerance small: about a vessel wall, far less than any covering structure', () => {
    expect(SELECTION.outline.depthToleranceMm).toBeGreaterThan(0);
    expect(SELECTION.outline.depthToleranceMm).toBeLessThanOrEqual(1.5);
    // The model is in metres; the tolerance is given in millimetres.
    expect(engine).toContain('const tolerance = SELECTION.outline.depthToleranceMm / 1000;');
  });

  it('uses the shared loop bound and no hex colour literals', () => {
    expect(outline).toContain('const MAX_R = SELECTION.outline.maxRadiusPx;');
    for (const source of [engine, outline, read('src/lib/explorer/engine/selection.ts')]) {
      expect(source.match(/["'`]#[0-9a-f]{6}["'`]/gi)).toBeNull();
    }
  });

  it('restores materials and render state even if a pass throws', () => {
    const render = slice(outline, '  render(', '  dispose(): void');
    expect(render).toMatch(/finally \{\s*for \(let i = 0; i < meshes\.length; i\+\+\) meshes\[i\]\.material = materials\[i\];\s*renderer\.autoClear = previousAutoClear;\s*renderer\.setRenderTarget\(previousTarget\);/);
  });

  it('frees every GPU resource it creates: on resize and on dispose', () => {
    const ensure = slice(outline, 'private ensureTargets(', '\n}'); // the last method: up to the class's closing brace
    const created = ensure.indexOf('new WebGLRenderTarget');
    for (const freed of ['this.mask?.depthTexture?.dispose();', 'this.mask?.dispose();', 'this.rows?.dispose();']) {
      expect(ensure.indexOf(freed)).toBeGreaterThanOrEqual(0);
      expect(ensure.indexOf(freed)).toBeLessThan(created);
    }
    // Re-created only when the drawing buffer changes size, never per frame or per selection.
    expect(ensure).toMatch(/if \(this\.mask && this\.mask\.width === width && this\.mask\.height === height\) return;/);
    const dispose = slice(outline, '  dispose(): void', 'private setRect(');
    for (const freed of ['this.mask?.dispose()', 'this.rows?.dispose()', 'this.quad.geometry.dispose()', 'this.rowMaterial.dispose()', 'this.columnMaterial.dispose()']) {
      expect(dispose).toContain(freed);
    }
    const engineDispose = slice(engine, 'dispose(): void', '// ─── Set-up ───');
    expect(engineDispose).toContain('this.outline?.dispose()');
  });
});
