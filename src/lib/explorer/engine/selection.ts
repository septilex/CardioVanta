/**
 * How a selected structure is shown in the Heart Explorer: a thin outline around it, and the other structures made
 * quieter. Pure data and helpers (no three.js), so they can be tested; HeartViewerEngine applies them.
 *
 * - The selected structure keeps its own colour and material. Nothing is added to its surface.
 * - The outline is drawn in screen space from a mask of the selected structure, so it is the same apparent width at
 *   every zoom level and on every display, and it is hidden wherever a nearer structure covers the selected one.
 * - Other structures are dimmed mostly by lowering their luminance, keeping most of their chroma and their hue, so
 *   chambers, arteries and veins stay distinguishable from one another while dimmed. The palette itself is unchanged.
 */

export const SELECTION = {
  outline: {
    /** Warm ivory (sRGB, 0–255): reads on both the dark stage and the red-brown muscle without looking like a glow. */
    colour: [239, 230, 214] as const,
    /** Apparent width in CSS pixels. */
    widthCssPx: 1.75,
    /** Slightly below 1 so the line sits on the image instead of on top of it. */
    opacity: 0.92,
    /** Largest search radius in drawing-buffer pixels; a compile-time loop bound in the outline shaders. */
    maxRadiusPx: 6,
    /**
     * How far (mm, toward the camera) the line is moved before the depth test against the frame. Vessels that lie in a
     * groove or against a chamber wall have that wall at almost exactly their own edge depth, which broke the line
     * into dashes; 1 mm keeps it continuous there, while anything that genuinely covers the selected structure (other
     * chambers and vessels, which are many millimetres nearer) still hides it.
     */
    depthToleranceMm: 1,
  },
  dim: {
    /** Linear-light factor for non-selected structures (0.5 lowers CIELAB L* by about 10 for the chambers). */
    luminance: 0.5,
    /** Share of each colour's chroma kept while dimmed (1 = all). Mostly luminance, a little desaturation. */
    chroma: 0.8,
  },
  /** On a light page (ViewerOptions.stage): strong dimming would leave a dark heart on ivory, so it is gentler. */
  dimLight: { luminance: 0.86, chroma: 0.92 },
  /** ...and the outline carries more of the selection there, so it is drawn this much wider. */
  lightWidth: 1.7,
  /** ...and burgundy around an isolated structure, which stands against the light page itself (sRGB, 0–255). */
  lightIsolated: [140, 13, 43] as const,
  /** ...and the selected structure gives off this much warm light (linear RGB). */
  lightGlow: [0.2, 0.022, 0.02] as const,
} as const;

/** Outline width in drawing-buffer pixels for a renderer pixel ratio. */
export function outlineWidthPx(pixelRatio: number): number {
  return SELECTION.outline.widthCssPx * Math.max(pixelRatio, 0.5);
}

/**
 * How far (in drawing-buffer pixels) the outline passes search for the selected structure's mask: the line's full
 * width plus one pixel for its anti-aliased outer edge, capped at the shaders' loop bound.
 */
export function outlineRadiusPx(pixelRatio: number): number {
  return Math.min(SELECTION.outline.maxRadiusPx, Math.ceil(outlineWidthPx(pixelRatio) + 1));
}

/** The outline colour as sRGB components in 0–1, written straight to the (sRGB) canvas. */
export function outlineColour(): [number, number, number] {
  const [r, g, b] = SELECTION.outline.colour;
  return [r / 255, g / 255, b / 255];
}

const LUMA = [0.2126, 0.7152, 0.0722] as const;

/**
 * The dimmed version of a colour, both in linear-light RGB (three.js Color components): a little chroma is removed by
 * moving toward the colour's own luminance, then the whole colour is scaled down. Hue is unchanged.
 */
export function dimmedLinear(
  rgb: readonly [number, number, number],
  { luminance, chroma }: { luminance: number; chroma: number } = SELECTION.dim
): [number, number, number] {
  const y = rgb[0] * LUMA[0] + rgb[1] * LUMA[1] + rgb[2] * LUMA[2];
  return rgb.map((c) => (y + (c - y) * chroma) * luminance) as [number, number, number];
}

export interface PixelRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * The drawing-buffer rectangle the outline passes cover, from the selected structure's projected bounds in normalised
 * device coordinates (null when any corner is behind the camera, which means: use the whole buffer). Rows count up from
 * the bottom, as in GL. Grown by `pad` pixels and clipped to the buffer; null when nothing of it is on screen.
 */
export function outlineRect(
  ndc: { minX: number; minY: number; maxX: number; maxY: number } | null,
  width: number,
  height: number,
  pad: number
): PixelRect | null {
  const full = { x0: 0, y0: 0, x1: width, y1: height };
  if (!ndc) return full;
  const x0 = Math.max(0, Math.floor(((ndc.minX + 1) / 2) * width) - pad);
  const y0 = Math.max(0, Math.floor(((ndc.minY + 1) / 2) * height) - pad);
  const x1 = Math.min(width, Math.ceil(((ndc.maxX + 1) / 2) * width) + pad);
  const y1 = Math.min(height, Math.ceil(((ndc.maxY + 1) / 2) * height) + pad);
  return x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : null;
}
