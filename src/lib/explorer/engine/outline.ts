/**
 * The selection outline: a thin line drawn in screen space around the visible edge of the selected structure.
 *
 * Three steps, all limited to the rectangle around the selected structure on screen:
 * 1. Mask: only the selected structure is drawn, in its flat ID material, into an off-screen target whose depth texture
 *    then marks the pixels it covers (and how far away its surface is at each of them).
 * 2. Rows: for every pixel, the horizontal offset to the nearest mask pixel within the search radius.
 * 3. Columns, drawn onto the canvas: from those offsets, the distance to the nearest mask pixel. Pixels just outside
 *    the mask get the line, with an anti-aliased outer edge. Each line pixel takes the depth of the selected surface
 *    next to it and is depth-tested against the frame already on the canvas, so the line disappears wherever a nearer
 *    structure covers the selected one (it never outlines a hidden part).
 *
 * With a smoothing radius (the light stage) the line instead follows the half-way contour of the blurred mask, centred on
 * the edge. Where one source mesh was cut in two, the border is a row of triangle teeth a few pixels long; the
 * contour runs through the middle of them as one even curve, and no gap opens between the line and the edge.
 *
 * Cost per frame while something is selected: the selected structure's meshes once more plus two rectangles; never one
 * extra draw per structure. Targets are created on first use, resized with the drawing buffer and freed in dispose().
 */
import {
  DepthTexture,
  GLSL3,
  Mesh,
  NearestFilter,
  PlaneGeometry,
  RGFormat,
  RedFormat,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector4,
  WebGLRenderTarget,
  type Group,
  type PerspectiveCamera,
  type Material,
  type WebGLRenderer,
} from "three";
import { SELECTION, outlineColour, type PixelRect } from "./selection";

const MAX_R = SELECTION.outline.maxRadiusPx;
/** Largest smoothing reach in drawing-buffer pixels (2.5 standard deviations), a loop bound like MAX_R. */
const MAX_BLUR = 24;

/**
 * Covers `uRect` (x0, y0, x1, y1 in drawing-buffer pixels) with the 2×2 plane; the camera matrices are not used.
 * (three.js declares the `position` attribute for ShaderMaterial.)
 */
const RECT_VERTEX = /* glsl */ `
uniform vec4 uRect;
uniform vec2 uSize;
void main() {
  vec2 t = position.xy * 0.5 + 0.5;
  vec2 px = mix(uRect.xy, uRect.zw, t);
  gl_Position = vec4(px / uSize * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Rows: 0 when no mask pixel lies within the radius on this row, otherwise the signed offset to the nearest + R + 1. */
const ROW_FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
uniform highp sampler2D uMaskDepth;
uniform int uRadius;
uniform ivec2 uBuffer;
uniform float uSigma;
out vec4 outColor;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int best = 0;
  int bestAbs = ${MAX_R + 1};
  for (int i = -${MAX_R}; i <= ${MAX_R}; i++) {
    int a = abs(i);
    if (a > uRadius || a >= bestAbs) continue;
    int x = p.x + i;
    if (x < 0 || x >= uBuffer.x) continue;
    if (texelFetch(uMaskDepth, ivec2(x, p.y), 0).r < 1.0) {
      best = i;
      bestAbs = a;
    }
  }
  float code = bestAbs > ${MAX_R} ? 0.0 : float(best + ${MAX_R + 1});
  // Second channel: the mask blurred along this row.
  float sum = 0.0;
  float weights = 0.0;
  int reach = min(${MAX_BLUR}, int(ceil(uSigma * 2.5)));
  if (uSigma > 0.0) for (int i = -reach; i <= reach; i++) {
    float w = exp(-0.5 * float(i * i) / (uSigma * uSigma));
    weights += w;
    int x = p.x + i;
    if (x >= 0 && x < uBuffer.x && texelFetch(uMaskDepth, ivec2(x, p.y), 0).r < 1.0) sum += w;
  }
  outColor = vec4(code / 255.0, weights > 0.0 ? sum / weights : 0.0, 0.0, 1.0);
}`;

/** Columns: distance to the nearest mask pixel, then the line's coverage, colour and depth. */
const COLUMN_FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
uniform highp sampler2D uRows;
uniform highp sampler2D uMaskDepth;
uniform int uRadius;
uniform ivec2 uBuffer;
uniform float uWidth;
uniform vec3 uColour;
uniform float uOpacity;
uniform float uNear;
uniform float uFar;
uniform float uTolerance;
uniform float uSigma;
out vec4 outColor;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float best = 1.0e9;
  ivec2 nearest = p;
  for (int j = -${MAX_R}; j <= ${MAX_R}; j++) {
    if (abs(j) > uRadius) continue;
    int y = p.y + j;
    if (y < 0 || y >= uBuffer.y) continue;
    int code = int(texelFetch(uRows, ivec2(p.x, y), 0).r * 255.0 + 0.5);
    if (code == 0) continue;
    int dx = code - ${MAX_R + 1};
    float d2 = float(dx * dx + j * j);
    if (d2 < best) {
      best = d2;
      nearest = ivec2(p.x + dx, y);
    }
  }
  float coverage;
  if (uSigma > 0.0) {
    if (best > 1.0e8) discard;
    float sum = 0.0;
    float weights = 0.0;
    int blur = min(${MAX_BLUR}, int(ceil(uSigma * 2.5)));
    for (int j = -blur; j <= blur; j++) {
      float w = exp(-0.5 * float(j * j) / (uSigma * uSigma));
      weights += w;
      int y = p.y + j;
      if (y >= 0 && y < uBuffer.y) sum += w * texelFetch(uRows, ivec2(p.x, y), 0).g;
    }
    // Near an edge the blurred mask falls off linearly, so its difference from one half is the distance to the contour.
    float d = abs(sum / weights - 0.5) * 2.5066 * uSigma;
    coverage = clamp(uWidth * 0.5 + 0.5 - d, 0.0, 1.0) * uOpacity;
    if (coverage <= 0.0) discard;
  } else {
    // Inside the selected structure (distance 0) or beyond the line: nothing.
    float reach = uWidth + 1.0;
    if (best < 0.5 || best >= reach * reach) discard;
    coverage = clamp(reach - sqrt(best), 0.0, 1.0) * uOpacity;
  }
  // The selected surface's own depth next to this pixel, so a nearer structure on the canvas hides the line; moved
  // uTolerance (view-space distance) toward the camera so a wall the structure lies against does not break it up.
  float depth = texelFetch(uMaskDepth, nearest, 0).r;
  float z = uNear * uFar / (uFar - depth * (uFar - uNear));
  z = max(uNear, z - uTolerance);
  gl_FragDepth = uFar / (uFar - uNear) * (1.0 - uNear / z);
  outColor = vec4(uColour * coverage, coverage);
}`;

export class SelectionOutline {
  private mask?: WebGLRenderTarget;
  private rows?: WebGLRenderTarget;
  private readonly quad: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly quadScene = new Scene();
  private readonly rowMaterial: ShaderMaterial;
  private readonly columnMaterial: ShaderMaterial;
  private readonly size = new Vector2();

  constructor() {
    // Each material gets its own uniform objects.
    const shared = () => ({
      uRect: { value: new Vector4() },
      uSize: { value: new Vector2(1, 1) },
      uBuffer: { value: new Vector2(1, 1) },
      uRadius: { value: 1 },
      uSigma: { value: 0 },
    });
    this.rowMaterial = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: RECT_VERTEX,
      fragmentShader: ROW_FRAGMENT,
      uniforms: { ...shared(), uMaskDepth: { value: null } },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.columnMaterial = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: RECT_VERTEX,
      fragmentShader: COLUMN_FRAGMENT,
      uniforms: {
        ...shared(),
        uRows: { value: null },
        uMaskDepth: { value: null },
        uWidth: { value: 1 },
        uColour: { value: outlineColour() },
        uOpacity: { value: 1 },
        uNear: { value: 0.1 },
        uFar: { value: 10 },
        uTolerance: { value: 0 },
      },
      transparent: true,
      premultipliedAlpha: true,
      depthTest: true,
      depthWrite: false,
      toneMapped: false,
    });
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.rowMaterial);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
  }

  /** The two passes' materials, to compile ahead of the first selection. */
  materials(): { rows: Material; columns: Material } {
    return { rows: this.rowMaterial, columns: this.columnMaterial };
  }

  /** The line's colour, sRGB 0-255. */
  setColour(rgb: readonly [number, number, number]): void {
    this.columnMaterial.uniforms.uColour.value = rgb.map((c) => c / 255);
  }

  /**
   * Draws the outline of `group` onto the canvas, which must already hold this frame (colour and depth). `rect` is the
   * area to cover in drawing-buffer pixels, `width` the line width and `radius` the search radius in the same units;
   * `tolerance` is the depth tolerance in scene units (metres); `smoothing` the blur's standard deviation in pixels (0: none).
   */
  render(
    renderer: WebGLRenderer,
    camera: PerspectiveCamera,
    group: Group,
    maskMaterial: Material,
    rect: PixelRect,
    width: number,
    radius: number,
    opacity: number,
    tolerance: number,
    smoothing = 0
  ): void {
    const { x: bw, y: bh } = renderer.getDrawingBufferSize(this.size);
    this.ensureTargets(bw, bh);
    const mask = this.mask!;
    const rows = this.rows!;
    const meshes = group.children as Mesh[];
    const materials = meshes.map((mesh) => mesh.material);
    const previousTarget = renderer.getRenderTarget();
    const previousAutoClear = renderer.autoClear;
    try {
      // 1. Mask of the selected structure alone (cleared to depth 1 = empty).
      for (const mesh of meshes) mesh.material = maskMaterial;
      renderer.autoClear = true;
      renderer.setRenderTarget(mask);
      renderer.render(group, camera);
      for (let i = 0; i < meshes.length; i++) meshes[i].material = materials[i];

      // 2. Rows, over the outline rectangle grown by the radius vertically (the column pass reads that far).
      const reach = Math.max(radius, Math.min(MAX_BLUR, Math.ceil(smoothing * 2.5)));
      this.setRect(this.rowMaterial, rect.x0, Math.max(0, rect.y0 - reach), rect.x1, Math.min(bh, rect.y1 + reach), bw, bh, radius);
      this.rowMaterial.uniforms.uSigma.value = this.columnMaterial.uniforms.uSigma.value = smoothing;
      this.rowMaterial.uniforms.uMaskDepth.value = mask.depthTexture;
      this.quad.material = this.rowMaterial;
      renderer.setRenderTarget(rows);
      renderer.render(this.quadScene, camera);

      // 3. Columns, composited onto the canvas over the frame already drawn there.
      this.setRect(this.columnMaterial, rect.x0, rect.y0, rect.x1, rect.y1, bw, bh, radius);
      const u = this.columnMaterial.uniforms;
      u.uRows.value = rows.texture;
      u.uMaskDepth.value = mask.depthTexture;
      u.uWidth.value = width;
      u.uOpacity.value = opacity;
      u.uNear.value = camera.near;
      u.uFar.value = camera.far;
      u.uTolerance.value = tolerance;
      this.quad.material = this.columnMaterial;
      renderer.autoClear = false;
      renderer.setRenderTarget(previousTarget);
      renderer.render(this.quadScene, camera);
    } finally {
      for (let i = 0; i < meshes.length; i++) meshes[i].material = materials[i];
      renderer.autoClear = previousAutoClear;
      renderer.setRenderTarget(previousTarget);
    }
  }

  dispose(): void {
    this.mask?.depthTexture?.dispose();
    this.mask?.dispose();
    this.rows?.dispose();
    this.mask = undefined;
    this.rows = undefined;
    this.quad.geometry.dispose();
    this.rowMaterial.dispose();
    this.columnMaterial.dispose();
  }

  private setRect(material: ShaderMaterial, x0: number, y0: number, x1: number, y1: number, bw: number, bh: number, radius: number) {
    const u = material.uniforms;
    (u.uRect.value as Vector4).set(x0, y0, x1, y1);
    (u.uSize.value as Vector2).set(bw, bh);
    (u.uBuffer.value as Vector2).set(bw, bh);
    u.uRadius.value = radius;
  }

  /** Creates the two targets at the drawing-buffer size, or re-creates them after a resize. */
  private ensureTargets(width: number, height: number) {
    if (this.mask && this.mask.width === width && this.mask.height === height) return;
    this.mask?.depthTexture?.dispose();
    this.mask?.dispose();
    this.rows?.dispose();
    const options = { format: RedFormat, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false };
    this.mask = new WebGLRenderTarget(width, height, { ...options, depthBuffer: true, depthTexture: new DepthTexture(width, height) });
    this.rows = new WebGLRenderTarget(width, height, { ...options, format: RGFormat, depthBuffer: false });
  }
}
