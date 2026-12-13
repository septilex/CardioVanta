/**
 * The realism heart's blood flow (M6): a simplified illustration, not a simulation. Particles move along constructed
 * centrelines (tools/heart-realism/flow.mjs) in the direction of flow, coloured by oxygenation (red: oxygenated,
 * blue: deoxygenated), with a speed that follows the beat's cycle:
 * - into the atria and through the atrioventricular valves mostly in diastole (early filling, then the atrial kick);
 * - out through the semilunar valves into the great arteries mostly in ventricular systole (ejection);
 * - in the coronary arteries mostly in diastole (the contracting wall squeezes them in systole), and out of the
 *   cardiac veins mostly in systole.
 * Two route groups can be shown separately: the chambers and great vessels, and the coronary circulation. Particles
 * deform with the heart (the same field as the tissue, beat.ts). Those in the chambers and great vessels are drawn
 * twice: plainly where nothing covers them, and faintly through the walls, so the flow inside the heart can be
 * followed without cutting it open. Coronary particles show only on the vessels facing the viewer.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  GreaterDepth,
  Group,
  LessEqualDepth,
  NormalBlending,
  Points,
  ShaderMaterial,
} from "three";
import { BEAT_GLSL, type BeatUniforms } from "./beat";

/** Flow routes JSON (written by tools/heart-realism/flow.mjs, which updates this name). */
export const FLOW_ROUTES_URL = "/models/explorer/heart-male-realism-flow.a853a071bc.json";

export type FlowGroup = "chambers" | "coronary";

export const FLOW = {
  /** Particles per group. */
  count: { chambers: 1800, coronary: 900 } as Record<FlowGroup, number>,
  /** Mean distance a particle moves per beat (m). */
  perBeatM: { chambers: 0.085, coronary: 0.045 } as Record<FlowGroup, number>,
  /** Particle diameter (m). */
  sizeM: { chambers: 0.0019, coronary: 0.0012 } as Record<FlowGroup, number>,
  /** Share of the lumen radius particles spread over. */
  spread: { chambers: 0.62, coronary: 0.45 } as Record<FlowGroup, number>,
  red: "#e23a4c",
  blue: "#4a78ec",
  /** Opacity of the faint pass drawn through the walls (chambers only). */
  throughWalls: 0.42,
  /**
   * Coronary particles run inside their vessels, just under its surface, and are drawn only where the vessel faces the
   * viewer: pulled this far toward the camera before the depth test (m), with no pass through the walls (which would
   * show the veins on the back of the heart across its front).
   */
  coronaryLiftM: 0.004,
};

interface RouteJson {
  id: string;
  colour: "red" | "blue";
  group: FlowGroup;
  weight: number;
  points: number[];
  radii: number[];
  kinds: number[];
}

export interface FlowJson {
  schemaVersion: number;
  routes: RouteJson[];
}

interface Route {
  colour: Color;
  points: Float32Array;
  radii: Float32Array;
  kinds: Uint8Array;
  /** Fraction along the ventricle segment it belongs to (kind ventricle only). */
  through: Float32Array;
  cum: Float32Array;
  length: number;
  /** Parallel-transported frame per point (two unit normals). */
  n1: Float32Array;
  n2: Float32Array;
}

export async function loadFlowRoutes(): Promise<FlowJson | null> {
  try {
    const response = await fetch(FLOW_ROUTES_URL);
    if (!response.ok) return null;
    return (await response.json()) as FlowJson;
  } catch {
    return null;
  }
}

// ─── Cycle-synced speed ───

const bump = (p: number, c: number, w: number) => {
  let d = Math.abs(p - c);
  d = Math.min(d, 1 - d);
  return Math.exp(-((d / w) ** 2));
};

/** Relative speed profiles over the cycle (phase 0..1, ventricular systole first), each normalised to mean 1. */
const RAW: Record<string, (p: number) => number> = {
  // veins and atria: venous return in ventricular systole (S) and early diastole (D), through the AV valves (E, A)
  inflow: (p) => 0.3 + 0.8 * bump(p, 0.25, 0.08) + 1.2 * bump(p, 0.5, 0.06) + 0.6 * bump(p, 0.86, 0.035),
  // ventricular filling (E wave, atrial kick)
  filling: (p) => 0.15 + 1.5 * bump(p, 0.5, 0.06) + 0.9 * bump(p, 0.86, 0.035),
  // ejection, with a little diastolic run-off in the arteries
  ejection: (p) => 0.05 + 2.4 * bump(p, 0.2, 0.07),
  outflow: (p) => 0.12 + 2.2 * bump(p, 0.2, 0.07),
  coronaryArtery: (p) => 0.35 + 1.0 * bump(p, 0.6, 0.15),
  coronaryVein: (p) => 0.4 + 1.0 * bump(p, 0.22, 0.08),
};
const PROFILE: Record<string, (p: number) => number> = {};
for (const [name, fn] of Object.entries(RAW)) {
  let mean = 0;
  for (let i = 0; i < 400; i++) mean += fn(i / 400) / 400;
  PROFILE[name] = (p) => fn(p) / mean;
}

/** Speed factor at phase p for a point of `kind` (`through`: fraction along the ventricle, inflow to outflow). */
export function flowSpeed(kind: number, through: number, p: number): number {
  switch (kind) {
    case 0:
      return PROFILE.inflow(p);
    case 1:
      return PROFILE.filling(p) * (1 - through) + PROFILE.ejection(p) * through;
    case 2:
      return PROFILE.outflow(p);
    case 3:
      return PROFILE.coronaryArtery(p);
    default:
      return PROFILE.coronaryVein(p);
  }
}

// ─── Particles ───

const VERTEX = /* glsl */ `
#include <common>
${BEAT_GLSL}
#include <clipping_planes_pars_vertex>
attribute vec3 tint;
attribute float scale;
uniform float pointScale;
uniform float sizeM;
uniform float towardCamera;
varying vec3 vTint;
void main() {
	vec3 transformed = position + beatOffset( position );
	vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
	mvPosition.xyz += normalize( -mvPosition.xyz ) * towardCamera;
	gl_Position = projectionMatrix * mvPosition;
	gl_PointSize = max( 1.5, sizeM * scale * pointScale / -mvPosition.z );
	vTint = tint;
	#include <clipping_planes_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <clipping_planes_pars_fragment>
uniform float opacity;
varying vec3 vTint;
void main() {
	#include <clipping_planes_fragment>
	vec2 c = gl_PointCoord * 2.0 - 1.0;
	float r2 = dot( c, c );
	if ( r2 > 1.0 ) discard;
	float edge = 1.0 - smoothstep( 0.55, 1.0, r2 );
	vec3 colour = mix( vTint, vec3( 1.0 ), 0.12 * ( 1.0 - r2 ) );
	gl_FragColor = vec4( colour, opacity * edge );
	#include <colorspace_fragment>
}
`;

interface Layer {
  routes: Route[];
  /** Per particle: route, position along it (m), cached segment, lateral offset (unit disc). */
  route: Uint16Array;
  s: Float32Array;
  seg: Uint32Array;
  ox: Float32Array;
  oy: Float32Array;
  geometry: BufferGeometry;
  position: BufferAttribute;
  plain: Points;
  through: Points;
  materials: ShaderMaterial[];
}

export class FlowParticles {
  readonly group = new Group();
  private readonly layers = new Map<FlowGroup, Layer>();
  private readonly shown: Record<FlowGroup, boolean> = { chambers: false, coronary: false };

  constructor(data: FlowJson, beat: BeatUniforms) {
    this.group.name = "realism-flow";
    for (const group of ["chambers", "coronary"] as FlowGroup[]) {
      const mine = data.routes.filter((r) => r.group === group);
      if (mine.length) this.layers.set(group, makeLayer(group, mine, beat));
    }
    for (const layer of this.layers.values()) {
      layer.plain.visible = layer.through.visible = false;
      this.group.add(layer.through, layer.plain);
    }
  }

  /** Every particle material (they take the section's clipping plane). */
  get materials(): ShaderMaterial[] {
    return [...this.layers.values()].flatMap((l) => l.materials);
  }

  isShown(group: FlowGroup): boolean {
    return this.shown[group];
  }

  setShown(group: FlowGroup, on: boolean) {
    this.shown[group] = on;
    const layer = this.layers.get(group);
    if (layer) {
      layer.plain.visible = on;
      layer.through.visible = on && group === "chambers";
    }
  }

  get anyShown(): boolean {
    return this.shown.chambers || this.shown.coronary;
  }

  /** Pixels per metre at unit distance (for the point size). */
  setPointScale(scale: number) {
    for (const m of this.materials) m.uniforms.pointScale.value = scale;
  }

  /** Moves the shown particles on by `dPhase` of a beat, at phase `phase`. */
  advance(phase: number, dPhase: number) {
    if (dPhase <= 0) return;
    for (const [group, layer] of this.layers) {
      if (!this.shown[group]) continue;
      const perBeat = FLOW.perBeatM[group];
      const spread = FLOW.spread[group];
      const { route, s, seg, ox, oy, routes } = layer;
      const pos = layer.position.array as Float32Array;
      for (let i = 0; i < s.length; i++) {
        const r = routes[route[i]];
        let k = seg[i];
        s[i] += perBeat * dPhase * flowSpeed(r.kinds[k], r.through[k], phase);
        if (s[i] >= r.length) {
          s[i] -= r.length;
          k = 0;
          const a = Math.random() * Math.PI * 2;
          const d = Math.sqrt(Math.random());
          ox[i] = Math.cos(a) * d;
          oy[i] = Math.sin(a) * d;
        }
        while (k < r.cum.length - 2 && r.cum[k + 1] < s[i]) k++;
        seg[i] = k;
        place(r, k, s[i], ox[i] * spread, oy[i] * spread, pos, i);
      }
      layer.position.needsUpdate = true;
    }
  }

  dispose() {
    for (const layer of this.layers.values()) {
      layer.geometry.dispose();
      for (const m of layer.materials) m.dispose();
    }
  }
}

function toRoute(json: RouteJson): Route {
  const n = json.radii.length;
  const points = Float32Array.from(json.points);
  const cum = new Float32Array(n);
  for (let i = 1; i < n; i++) {
    const dx = points[3 * i] - points[3 * i - 3];
    const dy = points[3 * i + 1] - points[3 * i - 2];
    const dz = points[3 * i + 2] - points[3 * i - 1];
    cum[i] = cum[i - 1] + Math.hypot(dx, dy, dz);
  }
  const kinds = Uint8Array.from(json.kinds);
  // fraction along each run of ventricle points
  const through = new Float32Array(n);
  for (let i = 0; i < n; ) {
    if (kinds[i] !== 1) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < n && kinds[j + 1] === 1) j++;
    for (let k = i; k <= j; k++) through[k] = j > i ? (cum[k] - cum[i]) / (cum[j] - cum[i]) : 0;
    i = j + 1;
  }
  // parallel transport
  const n1 = new Float32Array(3 * n);
  const n2 = new Float32Array(3 * n);
  let prev: V3 | null = null;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    const t = unit([points[3 * b] - points[3 * a], points[3 * b + 1] - points[3 * a + 1], points[3 * b + 2] - points[3 * a + 2]]);
    let u: V3;
    if (!prev) u = Math.abs(t[1]) < 0.9 ? cross(t, [0, 1, 0]) : cross(t, [1, 0, 0]);
    else u = sub(prev, scale(t, dot(prev, t)));
    u = unit(u);
    n1.set(u, 3 * i);
    n2.set(cross(t, u), 3 * i);
    prev = u;
  }
  return {
    colour: new Color(json.colour === "red" ? FLOW.red : FLOW.blue),
    points,
    radii: Float32Array.from(json.radii),
    kinds,
    through,
    cum,
    length: cum[n - 1],
    n1,
    n2,
  };
}

function place(r: Route, k: number, s: number, ox: number, oy: number, out: Float32Array, i: number) {
  const seg = r.cum[k + 1] - r.cum[k] || 1;
  const f = Math.min(1, Math.max(0, (s - r.cum[k]) / seg));
  const rad = r.radii[k] + (r.radii[k + 1] - r.radii[k]) * f;
  for (let c = 0; c < 3; c++) {
    const p = r.points[3 * k + c] + (r.points[3 * k + 3 + c] - r.points[3 * k + c]) * f;
    out[3 * i + c] = p + rad * (ox * r.n1[3 * k + c] + oy * r.n2[3 * k + c]);
  }
}

function makeLayer(group: FlowGroup, json: RouteJson[], beat: BeatUniforms): Layer {
  const routes = json.map(toRoute);
  const total = FLOW.count[group];
  // particles in proportion to each route's share of the flow times its length (chambers), or its weight (coronary,
  // where the weight already holds length and calibre)
  const share = json.map((j, i) => (group === "chambers" ? j.weight * routes[i].length : j.weight));
  const sum = share.reduce((a, b) => a + b, 0);
  const counts = share.map((w) => Math.max(4, Math.round((total * w) / sum)));
  const count = counts.reduce((a, b) => a + b, 0);
  const route = new Uint16Array(count);
  const s = new Float32Array(count);
  const seg = new Uint32Array(count);
  const ox = new Float32Array(count);
  const oy = new Float32Array(count);
  const positions = new Float32Array(3 * count);
  const tints = new Float32Array(3 * count);
  const scales = new Float32Array(count);
  const spread = FLOW.spread[group];
  let i = 0;
  counts.forEach((c, ri) => {
    const r = routes[ri];
    for (let n = 0; n < c; n++, i++) {
      route[i] = ri;
      s[i] = Math.random() * r.length;
      let k = 0;
      while (k < r.cum.length - 2 && r.cum[k + 1] < s[i]) k++;
      seg[i] = k;
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random());
      ox[i] = Math.cos(a) * d;
      oy[i] = Math.sin(a) * d;
      place(r, k, s[i], ox[i] * spread, oy[i] * spread, positions, i);
      // a little variation in shade and size so the stream does not look like beads on a string
      const shade = 0.85 + Math.random() * 0.25;
      tints[3 * i] = r.colour.r * shade;
      tints[3 * i + 1] = r.colour.g * shade;
      tints[3 * i + 2] = r.colour.b * shade;
      scales[i] = 0.75 + Math.random() * 0.5;
    }
  });
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(positions, 3);
  geometry.setAttribute("position", position);
  geometry.setAttribute("tint", new BufferAttribute(tints, 3));
  geometry.setAttribute("scale", new BufferAttribute(scales, 1));
  const material = (through: boolean) =>
    new ShaderMaterial({
      name: `flow:${group}:${through ? "through" : "plain"}`,
      uniforms: {
        ...beat,
        pointScale: { value: 800 },
        sizeM: { value: FLOW.sizeM[group] },
        towardCamera: { value: group === "coronary" ? FLOW.coronaryLiftM : 0 },
        opacity: { value: through ? FLOW.throughWalls : 0.95 },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      depthFunc: through ? GreaterDepth : LessEqualDepth,
      blending: NormalBlending,
      clipping: true,
    });
  const plainMaterial = material(false);
  const throughMaterial = material(true);
  const plain = new Points(geometry, plainMaterial);
  const through = new Points(geometry, throughMaterial);
  for (const p of [plain, through]) {
    p.frustumCulled = false;
    p.raycast = () => {};
  }
  plain.name = `flow-${group}`;
  through.name = `flow-${group}-through-walls`;
  plain.renderOrder = 20;
  through.renderOrder = 19;
  return { routes, route, s, seg, ox, oy, geometry, position, plain, through, materials: [plainMaterial, throughMaterial] };
}

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
