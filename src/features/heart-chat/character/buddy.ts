/**
 * The Heart Assistant as a 3D body, built in code from his character sheet (assets-source/heart-assistant): no model
 * file to download. He walks, waves, thinks, explains, points, shrugs, looks at the pointer and reacts when pressed.
 *
 * Every movement is a pose (a few joint angles). Each frame moves the joints a little towards the pose wanted now, so
 * any action can follow any other without a jump.
 */
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CapsuleGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  SRGBColorSpace,
  Scene,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { drawEmblem, drawFace, drawScreen, type Face } from "./face";

export type Act = "idle" | "think" | "explain" | "comfort" | "point" | "sleep" | "greet" | "approve" | "shrug" | "warn" | "poke";
export interface Buddy {
  /** What he does now. Greet, approve, shrug and poke are done once; then he goes back to what he was doing. */
  act(next: Act): void;
  talk(on: boolean): void;
  dispose(): void;
}

const RED = "#dc1a22";
const MAROON = "#8b0e2a";
const BLUE = "#1f62cf";
const COAT = "#f7f5f5";
const DARK = "#2b0a14";
const ONCE: Partial<Record<Act, number>> = { greet: 2.8, approve: 2.4, shrug: 3, poke: 1.15 };
const FPS = 40; // the answer is written on the same graphics card
const FACE_S = 1 / 14; // seconds between two drawings of the face
const WALK_SPEED = 2.7;
const SLEEP_AFTER = 75;

/* ─── Shape ─── */

/** The body's outline from the hips to the top: [height, radius]. */
const OUTLINE = [[0.5, 0], [0.52, 0.55], [0.62, 0.78], [0.9, 0.87], [1.25, 0.86], [1.6, 0.93], [2, 1.02], [2.35, 0.95], [2.62, 0.72], [2.78, 0.4], [2.83, 0]] as const;
const DEPTH = 0.86;
function radiusAt(y: number) {
  const i = Math.max(1, OUTLINE.findIndex(([h]) => h >= y));
  const [y0, r0] = OUTLINE[i - 1];
  const [y1, r1] = OUTLINE[i];
  const at = (n: number) => OUTLINE[Math.min(Math.max(n, 0), OUTLINE.length - 1)];
  const slope = (a: readonly [number, number], b: readonly [number, number]) => (b[1] - a[1]) / (b[0] - a[0] || 1);
  const h = y1 - y0;
  const t = Math.min(Math.max((y - y0) / h, 0), 1);
  const m0 = Math.max(-3, Math.min(3, slope(at(i - 2), [y1, r1]))) * h;
  const m1 = Math.max(-3, Math.min(3, slope([y0, r0], at(i + 1)))) * h;
  return Math.max(0, (2 * t ** 3 - 3 * t ** 2 + 1) * r0 + (t ** 3 - 2 * t ** 2 + t) * m0 + (3 * t ** 2 - 2 * t ** 3) * r1 + (t ** 3 - t ** 2) * m1);
}
/** A point on the body, `turn` radians from the front, `off` above the surface. */
const skin = (turn: number, y: number, off = 0) => {
  const r = radiusAt(y) + off;
  return new Vector3(r * Math.sin(turn), y, r * Math.cos(turn) * DEPTH);
};

/** A surface from a function of two numbers from 0 to 1. */
function sheet(columns: number, rows: number, at: (u: number, v: number) => Vector3): BufferGeometry {
  const points: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= columns; i++) {
      points.push(...at(i / columns, j / rows).toArray());
      uv.push(i / columns, j / rows);
      if (i < columns && j < rows) {
        const a = j * (columns + 1) + i;
        index.push(a, a + 1, a + columns + 1, a + 1, a + columns + 2, a + columns + 1);
      }
    }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A rounded screen that bulges towards the front. */
function dome(w: number, h: number, deep: number) {
  return sheet(40, 16, (u, v) => {
    const a = u * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const r = 1 - v;
    const x = Math.sign(c) * Math.abs(c) ** 0.72 * r;
    const y = Math.sign(s) * Math.abs(s) ** 0.82 * r;
    // It follows the round body as well as bulging.
    return new Vector3(x * w, y * h, deep * Math.sqrt(1 - r * r * 0.96) - 0.3 * (x * w) ** 2);
  });
}

/** The dome's picture is laid flat over its front. */
function flatPicture(g: BufferGeometry, w: number, h: number) {
  const p = g.getAttribute("position");
  const uv = g.getAttribute("uv") as BufferAttribute;
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) / (2 * w), 0.5 + p.getY(i) / (2 * h));
  return g;
}

/* ─── Joints ─── */

/** out: away from the side. fwd: to the front. turn: elbow points out. bend: elbow. wave: forearm side to side. */
type Arm = { out: number; fwd: number; turn: number; bend: number; wave: number; thumb: number; finger: number };
type Pose = { a: Arm; b: Arm; lean: number; roll: number; yaw: number; up: number; squash: number; tablet: number };
const REST: Arm = { out: 0.34, fwd: 0.1, turn: 0.3, bend: 0.4, wave: 0, thumb: 0.45, finger: 0.05 };
const HOLD: Arm = { out: 0.42, fwd: 0.62, turn: -0.15, bend: 1.25, wave: 0, thumb: 0.8, finger: 0.05 };
const STAND: Pose = { a: REST, b: REST, lean: 0, roll: 0, yaw: 0, up: 0, squash: 0, tablet: 0 };

/** The pose of an action `t` seconds after it began. a is the arm on the left of the screen, b on the right. */
function poseOf(act: Act, t: number, talking: boolean): Pose {
  const breath = Math.sin(t * 2.1);
  const beat = talking ? Math.sin(t * 7.5) : 0;
  const idle: Pose = { ...STAND, a: { ...REST, out: REST.out + breath * 0.025 }, b: { ...REST, out: REST.out + breath * 0.025 }, squash: breath * 0.012, roll: Math.sin(t * 0.8) * 0.018 };
  switch (act) {
    case "idle":
      return idle;
    case "greet":
      return { ...idle, a: { out: 2.35, fwd: 0.25, turn: 0, bend: 0.35, wave: Math.sin(t * 9) * 0.5, thumb: 0.9, finger: 1 }, roll: 0.07 + Math.sin(t * 4.5) * 0.03, up: Math.abs(Math.sin(t * 4.5)) * 0.07 };
    case "think":
      return { ...idle, a: { out: 0.1, fwd: 0.95, turn: 0.62, bend: 1.72 + Math.sin(t * 5) * 0.05, wave: 0, thumb: 0.9, finger: 0.7 }, b: { ...REST, out: 0.3, fwd: 0.5, turn: 1, bend: 1.45 }, lean: -0.05, roll: -0.08 + Math.sin(t * 1.6) * 0.05, yaw: 0.16 };
    case "explain":
      return {
        ...idle,
        a: { out: 0.55 + Math.sin(t * 2.3) * 0.16, fwd: 0.6 + Math.sin(t * 3.1) * 0.12, turn: -0.35, bend: 1.15 + Math.sin(t * 2.7) * 0.28, wave: Math.sin(t * 2.3) * 0.16, thumb: 0.8, finger: 0.9 },
        b: HOLD,
        tablet: 1,
        up: beat * 0.012,
        roll: Math.sin(t * 1.7) * 0.05,
        lean: 0.03,
      };
    case "comfort": // leans in a little, hands together, and moves slowly
      return { ...idle, a: { out: 0.12, fwd: 0.72, turn: 0.5, bend: 1.2, wave: 0, thumb: 0.7, finger: 0.05 }, b: { out: 0.12, fwd: 0.72, turn: 0.5, bend: 1.2, wave: 0, thumb: 0.7, finger: 0.05 }, lean: 0.07, roll: 0.07 + Math.sin(t * 0.9) * 0.02 };
    case "point":
      return { ...idle, b: { out: 1.5 + Math.sin(t * 2.4) * 0.05, fwd: 0.25, turn: 0, bend: 0.12, wave: 0, thumb: 0.5, finger: 1.25 }, yaw: 0.42, roll: -0.05, up: beat * 0.012 };
    case "approve":
      return { ...idle, a: { out: 0.4, fwd: 0.85, turn: 0.1, bend: 1.15, wave: 0, thumb: 1.5, finger: 0.15 }, up: Math.max(0, Math.sin(Math.min(t, 0.6) * 5.2)) * 0.16, roll: 0.06 };
    case "shrug":
      return { ...idle, a: { ...REST, out: 0.75, fwd: 0.4, turn: -0.9, bend: 1.5, finger: 1, thumb: 0.9 }, b: { ...REST, out: 0.75, fwd: 0.4, turn: -0.9, bend: 1.5, finger: 1, thumb: 0.9 }, roll: 0.1, up: 0.04 };
    case "warn":
      return { ...idle, a: { out: 0.35, fwd: 1.35, turn: 0, bend: 0.55, wave: 0, thumb: 0.8, finger: 1.1 }, lean: 0.1 };
    case "sleep":
      return { ...STAND, lean: 0.12, roll: 0.05, squash: Math.sin(t * 1.1) * 0.022 - 0.02, a: { ...REST, bend: 0.2, fwd: 0.18 }, b: { ...REST, bend: 0.2, fwd: 0.18 } };
    case "poke": {
      const jump = Math.max(0, Math.sin(Math.min(t / 0.75, 1) * Math.PI));
      return { ...idle, a: { ...REST, out: 2.2, fwd: 0.2, bend: 0.5, finger: 1, wave: Math.sin(t * 14) * 0.3 }, b: { ...REST, out: 2.2, fwd: 0.2, bend: 0.5, finger: 1, wave: Math.sin(t * 14) * 0.3 }, up: jump * 0.36, squash: jump * 0.05 - (t > 0.75 ? 0.07 : 0) };
    }
  }
}
const FACE: Record<Act, Face> = { idle: "normal", greet: "happy", think: "thinking", explain: "happy", comfort: "kind", point: "happy", approve: "excited", shrug: "processing", warn: "serious", sleep: "resting", poke: "excited" };

/** Moves every number of `now` towards `want`. */
function follow<T extends object>(now: T, want: T, share: number) {
  for (const key of Object.keys(want) as (keyof T)[]) {
    const to = want[key];
    if (typeof to === "number") (now[key] as number) += (to - (now[key] as number)) * share;
    else follow(now[key] as object, to as object, share);
  }
}

/* ─── The body ─── */

function build() {
  const outline = new MeshBasicMaterial({ color: DARK, side: BackSide });
  // Each part is drawn once more, a little larger and inside out: that leaves a dark line around it, as on the sheet.
  outline.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", "vec3 transformed = position + normalize(normal) * 0.022;");
  };
  const paint = (color: string, roughness = 0.3, more = {}) => new MeshStandardMaterial({ color, roughness, metalness: 0, ...more });
  const red = paint(RED);
  const deep = paint(MAROON);
  const blue = paint(BLUE);
  const coat = paint(COAT, 0.75, { side: DoubleSide });
  const dark = paint(DARK, 0.6);
  const steel = paint("#c9ced8", 0.25, { metalness: 0.5 });

  const add = (to: Object3D, shape: BufferGeometry, material: Material, line = true) => {
    const mesh = new Mesh(shape, material);
    if (line) mesh.add(new Mesh(shape, outline));
    to.add(mesh);
    return mesh;
  };
  const tube = (points: Vector3[], radius: number, steps = 28) => new TubeGeometry(new CatmullRomCurve3(points), steps, radius, 14);
  const picture = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const c = canvas.getContext("2d")!;
    draw(c);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return { c, texture };
  };

  const root = new Group(); // where he stands and which way he faces
  const hips = new Group(); // jumps and bobs
  const torso = new Group(); // leans and turns, while the feet stay
  torso.position.y = 0.55;
  const upper = new Group();
  upper.position.y = -0.55;
  root.add(hips);
  hips.add(torso);
  torso.add(upper);

  add(upper, sheet(56, 40, (u, v) => skin(u * Math.PI * 2, 0.5 + v * 2.33)), red);
  // The two atria round off the top of the heart.
  for (const [x, y, z, r] of [[-0.6, 2.38, 0.02, 0.47], [0.62, 2.34, -0.05, 0.42]] as const) add(upper, new SphereGeometry(r, 28, 20).translate(x, y, z), red);
  // Coronary arteries: raised lines over the muscle.
  const vein = (points: [number, number][], radius: number) => add(upper, tube(points.map(([turn, y]) => skin(turn, y, 0.004)), radius, 24), deep, false);
  vein([[-0.35, 2.62], [-0.75, 2.42], [-1.0, 2.15], [-1.02, 1.8], [-0.9, 1.6]], 0.026);
  vein([[-0.93, 2.28], [-1.2, 2.12], [-1.4, 1.85]], 0.018);
  vein([[0.35, 2.62], [0.8, 2.42], [1.05, 2.1], [1.0, 1.72]], 0.026);
  vein([[1.0, 2.2], [1.3, 2.0], [1.45, 1.75]], 0.018);
  vein([[-0.18, 1.52], [-0.05, 1.3], [-0.12, 1.05], [0.02, 0.8]], 0.02);
  vein([[-0.06, 1.3], [0.12, 1.12], [0.16, 0.95]], 0.014);

  // Great vessels: tubes with an open, dark end.
  const vessel = (points: [number, number, number][], radius: number, material: Material) => {
    const path = points.map((p) => new Vector3(...p));
    add(upper, tube(path, radius), material);
    const end = path.at(-1)!;
    const way = end.clone().sub(path.at(-2)!).normalize();
    const cap = new Group();
    cap.position.copy(end);
    cap.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), way);
    add(cap, new TorusGeometry(radius * 0.92, radius * 0.24, 10, 24), material);
    add(cap, new CircleGeometry(radius * 0.9, 24).translate(0, 0, 0.012), dark, false);
    upper.add(cap);
  };
  vessel([[-0.12, 2.5, 0.12], [-0.22, 2.95, 0.1], [0.05, 3.22, 0.02], [0.42, 3.1, -0.1], [0.62, 2.72, -0.22]], 0.235, red);
  vessel([[-0.2, 2.95, 0.08], [-0.36, 3.3, 0.06], [-0.44, 3.52, 0.05]], 0.16, red);
  vessel([[0.08, 3.2, 0], [0.12, 3.44, 0], [0.13, 3.58, 0]], 0.1, red);
  vessel([[0.32, 3.12, -0.06], [0.44, 3.36, -0.08], [0.5, 3.5, -0.08]], 0.1, red);
  vessel([[-0.02, 2.55, 0.34], [0.2, 2.82, 0.36], [0.6, 2.92, 0.26], [0.98, 3.0, 0.16]], 0.18, blue);
  vessel([[-0.6, 2.6, -0.05], [-0.78, 2.86, -0.06], [-1.08, 2.96, -0.06]], 0.14, blue);
  vessel([[0.8, 2.5, -0.05], [1.05, 2.6, -0.05], [1.2, 2.62, -0.05]], 0.1, red);
  vessel([[0.85, 2.3, -0.08], [1.1, 2.33, -0.08], [1.24, 2.32, -0.08]], 0.085, red);

  // Visor: a dark frame with a screen that shows his face.
  const visor = new Group();
  visor.position.set(0, 2.02, 0.73);
  visor.rotation.x = -0.05;
  add(visor, dome(0.8, 0.455, 0.2), dark);
  const face = picture(512, 292, (c) => drawFace(c, "normal", 0, 0, 0, false));
  const glass = new MeshStandardMaterial({ color: "#000", roughness: 0.34, emissive: "#fff", emissiveMap: face.texture });
  add(visor, flatPicture(dome(0.72, 0.385, 0.2), 0.72, 0.385).translate(0, 0, 0.05), glass, false);
  upper.add(visor);

  // Headset
  const ear = picture(128, 128, (c) => drawScreen(c, "ear"));
  for (const s of [-1, 1]) {
    const cup = new Group();
    cup.position.set(s * 0.98, 2.02, 0.12);
    cup.rotation.set(0, s * 1.25, 0);
    add(cup, new CylinderGeometry(0.29, 0.31, 0.2, 32).rotateX(Math.PI / 2), coat);
    add(cup, new CylinderGeometry(0.2, 0.2, 0.06, 32).rotateX(Math.PI / 2).translate(0, 0, 0.11), dark);
    add(cup, new CircleGeometry(0.17, 28).translate(0, 0, 0.145), new MeshBasicMaterial({ map: ear.texture }), false);
    upper.add(cup);
  }

  // Coat: open at the front, wider at the collar.
  const gap = (y: number) => 0.2 + 0.36 * ((y - 0.58) / 1.02);
  const hem = (v: number) => 0.58 + v * 1.02;
  const flare = (y: number) => 0.055 + 0.08 * (1 - (y - 0.58) / 1.02);
  add(upper, sheet(60, 14, (u, v) => skin(gap(hem(v)) + u * (Math.PI * 2 - 2 * gap(hem(v))), hem(v), flare(hem(v)))), coat);
  for (const s of [-1, 1]) {
    const lapel = sheet(6, 10, (u, v) => {
      const y = 1.02 + v * 0.6;
      const wide = 0.32 * Math.sin(Math.PI * v * 0.82); // it runs to a point at the bottom
      return skin(s * (gap(Math.min(y, 1.6)) - 0.03 * Math.min(1, v * 4) + (s > 0 ? u : 1 - u) * wide), y, flare(Math.min(y, 1.6)) + 0.03);
    });
    add(upper, lapel, coat);
  }
  const badge = picture(256, 256, drawEmblem);
  const onCoat = (turn: number, y: number, size: number, material: Material) => {
    const mesh = add(upper, new PlaneGeometry(size, size), material, false);
    mesh.position.copy(skin(turn, y, flare(y) + 0.028));
    mesh.rotation.y = turn;
  };
  onCoat(0.78, 0.98, 0.32, new MeshBasicMaterial({ map: badge.texture, transparent: true }));

  // Stethoscope, resting on the coat.
  const worn = (turn: number, y: number, off = 0.13) => skin(turn, y, off);
  add(upper, tube([worn(-2.4, 1.62, 0.08), worn(-1.3, 1.62, 0.12), worn(-0.62, 1.5), worn(-0.5, 1.28), worn(-0.55, 1.1)], 0.032, 40), deep);
  add(upper, tube([worn(2.4, 1.62, 0.08), worn(1.3, 1.62, 0.12), worn(0.66, 1.5), worn(0.6, 1.36)], 0.032, 40), deep);
  add(upper, new TorusGeometry(0.13, 0.026, 10, 28).translate(0, 0, 0).applyMatrix4(facing(-0.55, 0.97, 0.13)), steel);
  add(upper, new CylinderGeometry(0.1, 0.115, 0.06, 24).rotateX(Math.PI / 2).applyMatrix4(facing(0.6, 1.3, 0.14)), steel);

  // Backpack
  const pack = new Group();
  pack.position.set(0, 1.5, -1.0);
  add(pack, new RoundedBoxGeometry(1.22, 1.25, 0.5, 5, 0.18), deep);
  const packScreen = picture(256, 256, (c) => drawScreen(c, "pack"));
  add(pack, new PlaneGeometry(0.8, 0.8).rotateY(Math.PI).translate(0, 0, -0.262), new MeshBasicMaterial({ map: packScreen.texture, transparent: true }), false);
  upper.add(pack);

  const arms = ([-1, 1] as const).map((s) => {
    const shoulder = new Group();
    shoulder.position.set(s * 0.86, 1.46, 0.06);
    shoulder.rotation.order = "ZXY";
    add(shoulder, new CapsuleGeometry(0.2, 0.34, 6, 18).translate(0, -0.2, 0), coat);
    const elbow = new Group();
    elbow.position.y = -0.42;
    add(elbow, new CapsuleGeometry(0.185, 0.26, 6, 18).translate(0, -0.17, 0), coat);
    add(elbow, new CylinderGeometry(0.215, 0.225, 0.09, 24).translate(0, -0.34, 0), coat);
    const hand = new Group();
    hand.position.y = -0.52;
    add(hand, new SphereGeometry(0.2, 22, 16).scale(0.92, 1, 1), red);
    const thumb = new Group();
    thumb.position.set(-s * 0.05, 0.02, 0.12);
    add(thumb, new CapsuleGeometry(0.075, 0.15, 5, 14).rotateX(Math.PI / 2).translate(0, 0, 0.1), red);
    const finger = new Group();
    finger.position.y = -0.12;
    add(finger, new CapsuleGeometry(0.095, 0.16, 6, 16).translate(0, -0.12, 0.02), red);
    hand.add(thumb, finger);
    elbow.add(hand);
    shoulder.add(elbow);
    upper.add(shoulder);
    return { s, shoulder, elbow, hand, thumb, finger };
  });

  // The tablet he explains with.
  const tablet = new Group();
  tablet.position.set(0.02, -0.1, 0.36);
  tablet.rotation.set(1.35, 0, 0.12);
  const screen = picture(384, 512, (c) => drawScreen(c, "tablet"));
  add(tablet, new RoundedBoxGeometry(0.72, 0.94, 0.05, 4, 0.05), paint("#1a8fb5", 0.3));
  add(tablet, new PlaneGeometry(0.64, 0.86).translate(0, 0, 0.03), new MeshBasicMaterial({ map: screen.texture }), false);
  arms[1].hand.add(tablet);

  const legs = [-1, 1].map((s) => {
    const leg = new Group();
    leg.position.set(s * 0.41, 0.66, 0);
    add(leg, new CapsuleGeometry(0.33, 0.12, 8, 22).translate(0, -0.2, 0), red);
    add(leg, new SphereGeometry(0.36, 24, 16).scale(1, 0.62, 1.14).translate(0, -0.44, 0.07), red);
    hips.add(leg);
    return leg;
  });

  return { root, hips, torso, arms, legs, tablet, face };
}
/** Stands a flat part on the coat, facing outwards. */
function facing(turn: number, y: number, off: number) {
  const o = new Group();
  o.position.copy(skin(turn, y, off));
  o.rotation.y = turn;
  o.updateMatrix();
  return o.matrix;
}

function groundShadow() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const c = canvas.getContext("2d")!;
  const g = c.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, "rgba(60,15,25,.42)");
  g.addColorStop(0.55, "rgba(60,15,25,.16)");
  g.addColorStop(1, "rgba(60,15,25,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  return new Mesh(new PlaneGeometry(3.4, 2.1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: new CanvasTexture(canvas), transparent: true, depthWrite: false }));
}

/* ─── Life ─── */

/** Draws him in `box`. Throws when the browser has no WebGL. `reduced`: he changes pose, but does not walk or sway. */
export function createBuddy(box: HTMLElement, { reduced = false, onPoke = () => {} }: { reduced?: boolean; onPoke?: () => void } = {}): Buddy {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.domElement.setAttribute("aria-hidden", "true");
  box.append(renderer.domElement);
  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const room = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = room.texture;
  scene.environmentIntensity = 0.22; // more, and the white room washes his red out to pink
  pmrem.dispose();
  const key = new DirectionalLight("#ffffff", 2.5);
  key.position.set(-3, 6, 6);
  const rim = new DirectionalLight("#ffe3e6", 1.1);
  rim.position.set(4, 4, -4);
  scene.add(new HemisphereLight("#fff", "#b0606c", 0.7), key, rim);

  const body = build();
  const shadow = groundShadow();
  scene.add(body.root, shadow);
  const camera = new PerspectiveCamera(26, 1, 0.1, 60);

  let wide = 6; // the width in view where he stands
  const size = () => {
    const { clientWidth: w, clientHeight: h } = box;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // The whole body and a jump fit, however narrow the box is.
    const tall = Math.max(4.9, 4.1 / camera.aspect);
    const far = tall / 2 / Math.tan((camera.fov * Math.PI) / 360);
    camera.position.set(0, 2.45, far);
    camera.lookAt(0, 2.05, 0);
    camera.updateProjectionMatrix();
    wide = tall * camera.aspect;
  };
  const resize = new ResizeObserver(size);
  resize.observe(box);
  size();

  let base: Act = "idle";
  let once: Act | null = null;
  let since = 0; // when the present action began
  let talking = false;
  let rested = 0; // seconds with nothing to do
  let clock = 0;
  let last = 0;
  let frame = 0;
  let stride = 0;
  let faced = 0; // when the face was last drawn
  let spin = 0; // turned by hand
  let drag: { x: number; from: number; far: boolean } | null = null;
  const look = new Vector2();
  const eyes = new Vector2();
  const now: Pose = { ...STAND, a: { ...REST }, b: { ...REST } };
  const spot = { x: reduced ? 0 : -wide / 2 - 1.6, yaw: 0 };
  const start = (act: Act) => {
    since = clock;
    rested = 0;
    return act;
  };

  const draw = (time: number) => {
    frame = requestAnimationFrame(draw);
    if (time - last < 1000 / FPS - 2) return;
    const dt = Math.min((time - last) / 1000, 0.06);
    last = time;
    clock += dt;
    if (once && clock - since > ONCE[once]!) {
      once = null;
      since = clock;
    }
    if (!once && base === "idle" && !talking) rested += dt;
    if (rested > SLEEP_AFTER && base === "idle") base = start("sleep");

    // Where he stands: he walks there on his feet.
    const left = -spot.x;
    const walking = !reduced && Math.abs(left) > 0.04;
    if (walking) {
      const step = Math.sign(left) * Math.min(Math.abs(left), WALK_SPEED * dt * Math.min(1, 0.35 + Math.abs(left)));
      spot.x += step;
      stride += dt * 9.5;
      since = clock; // the action itself starts when he has arrived
    } else spot.x = 0;
    const ease = (speed: number) => 1 - Math.exp(-dt * speed);
    spot.yaw += ((walking ? Math.sign(left) * 1.05 : 0) - spot.yaw) * ease(9);
    if (!drag) spin += (Math.round(spin / (Math.PI * 2)) * Math.PI * 2 - spin) * ease(5);

    const act = once ?? base;
    const t = reduced ? 0.4 : clock - since;
    const want = walking ? poseOf("idle", clock, false) : poseOf(act, t, talking);
    if (walking) {
      want.a = { ...REST, fwd: Math.sin(stride) * 0.7, bend: 0.7 };
      want.b = { ...REST, fwd: -Math.sin(stride) * 0.7, bend: 0.7 };
      want.up = Math.abs(Math.sin(stride)) * 0.09;
      want.roll = Math.sin(stride) * 0.06;
    }
    follow(now, want, reduced ? 1 : ease(act === "poke" || walking ? 20 : 10));
    eyes.lerp(look, ease(6));

    const seeing = act === "sleep" || walking ? 0 : 1;
    body.root.position.x = spot.x;
    body.root.rotation.y = spot.yaw + spin;
    body.hips.position.y = now.up;
    body.torso.rotation.set(now.lean + eyes.y * 0.1 * seeing, now.yaw + eyes.x * 0.38 * seeing, now.roll);
    body.torso.scale.set(1 - now.squash * 0.6, 1 + now.squash, 1 - now.squash * 0.6);
    for (const { s, shoulder, elbow, thumb, finger } of body.arms) {
      const j = s < 0 ? now.a : now.b;
      shoulder.rotation.set(-j.fwd, -s * j.turn, s * j.out);
      elbow.rotation.set(-j.bend, 0, s * j.wave);
      thumb.scale.set(1, 1, Math.max(0.05, j.thumb));
      finger.scale.set(1, Math.max(0.05, j.finger), 1);
    }
    body.legs.forEach((leg, i) => {
      const swing = walking ? Math.sin(stride) * (i ? 1 : -1) * 0.55 : 0;
      leg.rotation.x += (swing - leg.rotation.x) * ease(18);
    });
    body.tablet.visible = now.tablet > 0.05;
    body.tablet.scale.setScalar(Math.max(0.05, now.tablet));
    shadow.position.x = spot.x;
    shadow.scale.setScalar(1 - now.up * 0.5);

    // The glowing face is slow to draw and to send to the graphics card: a third of the frames is enough for it.
    if (clock - faced > FACE_S || !faced) {
      faced = clock;
      drawFace(body.face.c, walking ? "happy" : FACE[act], reduced ? 1 : clock, eyes.x * seeing, eyes.y * seeing, talking);
      body.face.texture.needsUpdate = true;
    }
    renderer.render(scene, camera);
  };
  frame = requestAnimationFrame(draw);

  /* He sees the pointer anywhere on the page. Only a press on him is his; every other press goes to the heart behind. */
  const ray = new Raycaster();
  const hits = (e: PointerEvent) => {
    const r = box.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return false;
    ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
    return ray.intersectObject(body.root, true).length > 0;
  };
  const host = box.parentElement!;
  const move = (e: PointerEvent) => {
    if (drag) {
      const by = e.clientX - drag.x;
      if (Math.abs(by) > 5) drag.far = true;
      if (drag.far) spin = drag.from + by * 0.012;
      return;
    }
    const r = box.getBoundingClientRect();
    const at = r.left + r.width * (0.5 + spot.x / wide);
    const clamp = (n: number) => Math.max(-1, Math.min(1, n));
    look.set(clamp((e.clientX - at) / (window.innerWidth * 0.45)), clamp((e.clientY - r.top - r.height * 0.42) / (window.innerHeight * 0.5)));
    if (base === "sleep") base = start("idle");
    if (!e.buttons) host.style.cursor = e.target instanceof Node && host.contains(e.target) && hits(e) ? "grab" : "";
  };
  const down = (e: PointerEvent) => {
    if (e.target instanceof Element && e.target.closest("button, a")) return;
    if (!hits(e)) return;
    e.stopPropagation();
    e.preventDefault();
    drag = { x: e.clientX, from: spin, far: false };
  };
  const up = () => {
    // An emergency is no time to play.
    if (drag && !drag.far && base !== "warn") {
      once = start("poke");
      onPoke();
    }
    drag = null;
  };
  window.addEventListener("pointermove", move);
  host.addEventListener("pointerdown", down, true);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);

  return {
    act(next) {
      if (ONCE[next]) once = start(next);
      else if (next !== base) {
        base = start(next);
        once = null;
      }
    },
    talk(on) {
      talking = on;
      rested = 0;
    },
    dispose() {
      cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener("pointermove", move);
      host.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      host.style.cursor = "";
      scene.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        o.geometry.dispose();
        const m = o.material as MeshStandardMaterial;
        m.map?.dispose();
        m.emissiveMap?.dispose();
        m.dispose();
      });
      room.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
