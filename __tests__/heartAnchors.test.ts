/**
 * Label anchors on real three.js geometry (no renderer needed): a wide "chamber" slab with a thin "vessel" lying on
 * its front surface, partly sunk into it, and a second vessel hidden behind it. The camera and viewport match the
 * desktop explorer (FOV 30, 936 x 620 CSS px, 0.42 m away), where the thin vessel is about 4 px wide on screen, like
 * the small cardiac vein in the Phase 2A audit.
 */
import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  AnchorFinder,
  interiorPixels,
  MIN_CLEAR_MARGIN_PX,
  RING_RADII_PX,
  SelectionAnchor,
  structureOf,
  type AnchorTarget,
  type CoverageMap,
  type ScreenRect,
} from '../src/lib/explorer/engine/anchors';
import { CameraRestTracker } from '../src/lib/explorer/engine/cameraRest';

const VIEW = { width: 936, height: 620 };
const VESSEL_RADIUS = 0.0007; // 1.4 mm across
const SLAB_FRONT = 0.01;

function part(scene: Scene, pickables: Mesh[], id: string, geometry: BufferGeometry): AnchorTarget {
  const group = new Group();
  group.name = id;
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }));
  mesh.userData.structureId = id;
  group.add(mesh);
  scene.add(group);
  pickables.push(mesh);
  const position = geometry.getAttribute('position');
  const samples: Vector3[] = [];
  for (let i = 0; i < position.count; i++) samples.push(new Vector3().fromBufferAttribute(position, i));
  return { id, group, samples };
}

function makeScene() {
  const scene = new Scene();
  const pickables: Mesh[] = [];
  const camera = new PerspectiveCamera(30, VIEW.width / VIEW.height, 0.001, 10);
  camera.position.set(0, 0, 0.42);
  camera.lookAt(0, 0, 0);
  scene.add(camera);
  const chamber = part(scene, pickables, 'chamber', new BoxGeometry(0.1, 0.1, 2 * SLAB_FRONT));
  // Horizontal thin vessel on the front surface, its axis 0.5 mm above it (so 0.2 mm is sunk into the chamber).
  const vesselGeometry = new CylinderGeometry(VESSEL_RADIUS, VESSEL_RADIUS, 0.06, 24, 8, true)
    .rotateZ(Math.PI / 2)
    .translate(0, -0.02, SLAB_FRONT + 0.0005);
  const vessel = part(scene, pickables, 'vessel', vesselGeometry);
  // A vertical vessel just behind the back surface: hidden from the front, in plain view from the +X side.
  const hiddenGeometry = new CylinderGeometry(VESSEL_RADIUS, VESSEL_RADIUS, 0.06, 24, 8, true).translate(
    0.03,
    0,
    -SLAB_FRONT - 0.002
  );
  const hidden = part(scene, pickables, 'hidden-vessel', hiddenGeometry);
  let rasterised = 0;
  // Coverage by casting the click ray through every pixel centre: exact, and what the ID render approximates.
  const coverage = (area: ScreenRect): CoverageMap => {
    const x = Math.floor(area.left);
    const y = Math.floor(area.top);
    const width = Math.ceil(area.right) - x;
    const height = Math.ceil(area.bottom) - y;
    const ids: (string | null)[] = [];
    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) ids.push(structureOf(finder.hitAt(x + col + 0.5, y + row + 0.5)));
    }
    rasterised += width * height;
    return { x, y, width, height, scaleX: 1, scaleY: 1, ids };
  };
  const finder: AnchorFinder = new AnchorFinder(camera, scene, () => pickables, () => VIEW, coverage);
  return { scene, camera, pickables, chamber, vessel, hidden, finder, rasterised: () => rasterised };
}

const screenOf = (finder: AnchorFinder, target: AnchorTarget, local: Vector3) =>
  finder.project(target.group.localToWorld(local.clone()));

/**
 * Adds a plate behind the chamber that sticks out past the chamber's right edge by `px` CSS px on screen, like a
 * vessel that only peeks out from behind a chamber (the left inferior pulmonary vein seen from the front).
 */
function addPeeking(scene: Scene, pickables: Mesh[], finder: AnchorFinder, id: string, px: number) {
  const front = -SLAB_FRONT - 0.004; // clear of the hidden vessel, which reaches back to about -12.7 mm
  // Screen x is linear in world x at a fixed depth (camera on the z axis), so solve for the plate's right edge.
  const edge = finder.project(new Vector3(0.05, 0, SLAB_FRONT)).x;
  const at = (x: number) => finder.project(new Vector3(x, 0, front)).x;
  const perMetre = (at(0.01) - at(0)) / 0.01;
  const right = (edge + px - at(0)) / perMetre;
  const geometry = new BoxGeometry(right - 0.01, 0.03, 0.004).translate((right + 0.01) / 2, 0.01, front - 0.002);
  return part(scene, pickables, id, geometry);
}

describe('anchor finder', () => {
  it('reports a genuinely hidden structure as occluded, never as visible', () => {
    const { finder, hidden } = makeScene();
    const result = finder.find(hidden);
    expect(result.state).toBe('occluded');
    expect(result.marginPx).toBe(0);
    // The leader line still has somewhere to point, and that pixel really shows the chamber in front.
    const { x, y } = screenOf(finder, hidden, result.local!);
    finder.sync();
    expect(structureOf(finder.hitAt(x, y))).toBe('chamber');
  });

  it('keeps the occluded state through a selection (the Phase 2A defect reset it to visible)', () => {
    const { finder, hidden, vessel } = makeScene();
    const anchor = new SelectionAnchor(finder);
    anchor.select(vessel, null);
    expect(anchor.state).toBe('visible');
    anchor.select(hidden, null);
    expect(anchor.id).toBe('hidden-vessel');
    expect(anchor.state).toBe('occluded');
    anchor.settle(hidden);
    expect(anchor.state).toBe('occluded');
    expect(anchor.settled).toBe(true);
  });

  it('puts a thin vessel anchor on a stable interior point that a click resolves to the vessel', () => {
    const { finder, vessel } = makeScene();
    const result = finder.find(vessel);
    expect(result.state).toBe('visible');
    expect(result.marginPx).toBeGreaterThanOrEqual(1.5);
    const { x, y } = screenOf(finder, vessel, result.local!);
    finder.sync();
    expect(structureOf(finder.hitAt(x, y))).toBe('vessel');
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = result.marginPx;
      expect(structureOf(finder.hitAt(x + Math.cos(a) * r, y + Math.sin(a) * r))).toBe('vessel');
    }
    // The anchor is the surface point that pixel shows, on the camera-facing side of the vessel.
    const world = vessel.group.localToWorld(result.local!.clone());
    expect(world.z).toBeGreaterThan(SLAB_FRONT + 0.0005);
  });

  it('detects the wrong overlapping structure at the edge of a thin vessel', () => {
    const { finder, vessel } = makeScene();
    const { local } = finder.find(vessel);
    const centre = screenOf(finder, vessel, local!);
    finder.sync();
    // Walk outward from the anchor until the pixel shows the chamber the vessel lies on.
    let edge = centre.y;
    while (structureOf(finder.hitAt(centre.x, edge)) === 'vessel') edge += 0.05;
    expect(structureOf(finder.hitAt(centre.x, edge))).toBe('chamber');
    expect(edge - centre.y).toBeLessThan(3);
    // A point there has no margin, so it is never chosen as an anchor or trusted for a click.
    expect(finder.marginAt(centre.x, edge - 0.05, 'vessel')).toBe(0);
    // A vessel vertex sunk into the chamber is not accepted: its pixel shows a different surface point, so the old
    // "first hit belongs to the same structure, within 2 mm" test would have passed it.
    const sunk = vessel.samples.reduce((low, p) => (p.z < low.z ? p : low));
    expect(sunk.z).toBeLessThan(SLAB_FRONT);
    expect(finder.check(vessel, sunk).visible).toBe(false);
  });

  it('keeps full precision, and the margin makes the 0.1 px display rounding harmless', () => {
    const { finder, vessel } = makeScene();
    const { local, marginPx } = finder.find(vessel);
    const { x, y } = screenOf(finder, vessel, local!);
    // Full precision is kept (the projection is not snapped to the display grid).
    expect(Math.abs(x * 10 - Math.round(x * 10)) + Math.abs(y * 10 - Math.round(y * 10))).toBeGreaterThan(0);
    expect(marginPx).toBeGreaterThanOrEqual(RING_RADII_PX[3]);
    finder.sync();
    for (const rx of [Math.floor(x * 10) / 10, Math.ceil(x * 10) / 10]) {
      for (const ry of [Math.floor(y * 10) / 10, Math.ceil(y * 10) / 10]) {
        expect(structureOf(finder.hitAt(rx, ry))).toBe('vessel');
      }
    }
  });

  it('reports a sliver too thin to see as unclear, not visible, and never as occluded', () => {
    const { finder, scene, pickables } = makeScene();
    const sliver = addPeeking(scene, pickables, finder, 'sliver', 1.5);
    const result = finder.find(sliver);
    expect(result.state).toBe('unclear');
    expect(result.marginPx).toBe(0);
    // It really is in front at that pixel (so "occluded" would be wrong too), but not all around it.
    const { x, y } = screenOf(finder, sliver, result.local!);
    finder.sync();
    expect(structureOf(finder.hitAt(x, y))).toBe('sliver');
    expect(finder.marginAt(x, y, 'sliver')).toBeLessThan(MIN_CLEAR_MARGIN_PX);
    // Through a selection and a settle, it stays unclear and offers no click target.
    const anchor = new SelectionAnchor(finder);
    anchor.select(sliver, null);
    expect(anchor.state).toBe('unclear');
    anchor.settle(sliver);
    expect(anchor.state).toBe('unclear');
    expect(anchor.settled).toBe(true);
    expect(anchor.home).toBeNull();
  });

  it('reports the same structure peeking out further as clearly visible, with a margin around the anchor', () => {
    const { finder, scene, pickables } = makeScene();
    const plate = addPeeking(scene, pickables, finder, 'plate', 6);
    const result = finder.find(plate);
    expect(result.state).toBe('visible');
    expect(result.marginPx).toBeGreaterThanOrEqual(MIN_CLEAR_MARGIN_PX);
    const { x, y } = screenOf(finder, plate, result.local!);
    finder.sync();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = result.marginPx;
      expect(structureOf(finder.hitAt(x + Math.cos(a) * r, y + Math.sin(a) * r))).toBe('plate');
    }
  });

  it('shows a clicked sliver where it was clicked, until the next rest finds it unclear', () => {
    const { finder, scene, pickables } = makeScene();
    const sliver = addPeeking(scene, pickables, finder, 'sliver', 1.5);
    const { local } = finder.find(sliver);
    const { x, y } = screenOf(finder, sliver, local!);
    const hit = finder.pickAt(x, y)!;
    expect(structureOf(hit)).toBe('sliver');
    const anchor = new SelectionAnchor(finder);
    anchor.select(sliver, hit.point);
    expect(anchor.state).toBe('visible');
    anchor.settle(sliver); // the rest right after the click: the user's own click shows where it is
    expect(anchor.state).toBe('visible');
    expect(anchor.local!.distanceTo(sliver.group.worldToLocal(hit.point.clone()))).toBeLessThan(1e-9);
    anchor.settle(sliver); // any later rest (for example after turning the heart) applies the usual rule
    expect(anchor.state).toBe('unclear');
  });

  it('gives a click target for the unselected position, apart from the lifted selection', () => {
    const { finder, vessel, hidden } = makeScene();
    const anchor = new SelectionAnchor(finder);
    // Selected structures lift outward; lift the vessel 2 mm down and towards the camera (about 5 px down on screen).
    const lift = new Vector3(0, -0.002, 0.0005);
    vessel.home = new Vector3();
    vessel.group.position.copy(lift);
    anchor.select(vessel, null);
    anchor.settle(vessel);
    expect(anchor.state).toBe('visible');
    const home = anchor.home!;
    expect(home).not.toBeNull();
    expect(vessel.group.position.equals(lift)).toBe(true); // the lifted pose is restored after measuring
    const label = screenOf(finder, vessel, anchor.local!);
    expect(Math.hypot(label.x - home.x, label.y - home.y)).toBeGreaterThan(3);
    expect(home.marginPx).toBeGreaterThanOrEqual(MIN_CLEAR_MARGIN_PX);

    // Clear the selection (the vessel drops back), then click: the home target selects the vessel, while the lifted
    // label position, which the old browser check clicked, now shows the chamber the vessel lies on.
    vessel.group.position.set(0, 0, 0);
    finder.sync();
    expect(structureOf(finder.hitAt(home.x, home.y))).toBe('vessel');
    expect(finder.marginAt(home.x, home.y, 'vessel')).toBe(home.marginPx);
    expect(structureOf(finder.hitAt(label.x, label.y))).toBe('chamber');

    // An occluded anchor offers no click target.
    const other = new SelectionAnchor(finder);
    other.select(hidden, null);
    other.settle(hidden);
    expect(other.state).toBe('occluded');
    expect(other.home).toBeNull();
  });

  it('reports a structure outside the view as unavailable', () => {
    const { finder, vessel, camera } = makeScene();
    camera.position.set(0.5, 0, 0.42);
    camera.lookAt(0.5, 0, 0);
    const result = finder.find(vessel);
    expect(result.state).toBe('unavailable');
    expect(finder.find({ id: 'empty', group: new Group(), samples: [] })).toEqual({
      local: null,
      state: 'unavailable',
      marginPx: 0,
    });
  });

  it('keeps a still-good anchor at rest and replaces one that has become hidden', () => {
    const { finder, vessel, scene, pickables } = makeScene();
    const anchor = new SelectionAnchor(finder);
    anchor.select(vessel, null);
    const first = anchor.local!.clone();
    anchor.settle(vessel);
    expect(anchor.settled).toBe(true);
    expect(anchor.local!.equals(first)).toBe(true);
    // Something moves in front of the anchor: at rest it is re-found (elsewhere on the vessel) rather than kept.
    const { x } = screenOf(finder, vessel, first);
    const cover = new Mesh(new BoxGeometry(0.004, 0.004, 0.001), new MeshBasicMaterial({ side: DoubleSide }));
    cover.userData.structureId = 'cover';
    const world = vessel.group.localToWorld(first.clone());
    cover.position.set(world.x, world.y, world.z + 0.003);
    scene.add(cover);
    pickables.push(cover);
    expect(finder.check(vessel, first).visible).toBe(false);
    anchor.settle(vessel);
    expect(anchor.state).toBe('visible');
    expect(anchor.local!.distanceTo(first)).toBeGreaterThan(0.002);
    const moved = screenOf(finder, vessel, anchor.local!);
    finder.sync();
    expect(structureOf(finder.hitAt(moved.x, moved.y))).toBe('vessel');
    expect(Math.abs(moved.x - x)).toBeGreaterThan(1);
  });

  it('re-verifies a selection changed while the camera was still moving, once the camera is at rest', () => {
    const { finder, vessel, hidden, camera } = makeScene();
    const controls = new OrbitControls(camera, document.createElement('div'));
    controls.enableDamping = true;
    controls.update();
    const tracker = new CameraRestTracker(controls, 0.12);
    const step = () => tracker.step(16, false, 620 / 2 / Math.tan((15 * Math.PI) / 180));
    const anchor = new SelectionAnchor(finder);

    // Swing the camera round to the +X side; select one structure, then another, before it stops.
    controls.rotateLeft(-Math.PI / 2);
    for (let i = 0; i < 3; i++) expect(step()).toBe('moving');
    anchor.select(vessel, null);
    expect(anchor.settled).toBe(false);
    for (let i = 0; i < 3; i++) expect(step()).toBe('moving');
    anchor.select(hidden, null);
    expect(anchor.id).toBe('hidden-vessel');
    expect(anchor.settled).toBe(false);
    const provisional = { state: anchor.state, local: anchor.local?.clone() };

    let frames = 0;
    while (step() !== 'rest') frames += 1;
    expect(frames).toBeGreaterThan(10);
    expect(camera.position.x).toBeGreaterThan(0.41);
    anchor.settle(vessel); // a stale settle for the previous selection is ignored
    expect(anchor.settled).toBe(false);
    anchor.settle(hidden);
    expect(anchor.settled).toBe(true);
    // From the side the "hidden" vessel is in plain view, and its anchor is checked against this final pose.
    expect(anchor.state).toBe('visible');
    expect(anchor.marginPx).toBeGreaterThanOrEqual(1.5);
    const { x, y } = screenOf(finder, hidden, anchor.local!);
    finder.sync();
    expect(structureOf(finder.hitAt(x, y))).toBe('hidden-vessel');
    // The provisional anchor came from a pose the camera has since left.
    expect(provisional.state === 'visible' && provisional.local!.equals(anchor.local!)).toBe(false);
  });
});

describe('interior pixels', () => {
  // A 9 x 5 block: a 1 px thin line along row 1 and a 5 x 3 patch, side by side.
  const W = 9;
  const H = 5;
  const map = (rows: string[]): CoverageMap => ({
    x: 10,
    y: 20,
    width: W,
    height: H,
    scaleX: 1,
    scaleY: 1,
    ids: rows.join('').split('').map((c) => (c === 'a' ? 'a' : c === 'b' ? 'b' : null)),
  });
  const grid = map(['aaa......', '...bbbbb.', '...bbbbb.', '...bbbbb.', '.........']);

  it('picks the pixel deepest inside the visible area, not one on its edge', () => {
    const [best] = interiorPixels(grid, 'b', 4);
    expect(best).toEqual({ x: 10 + 5 + 0.5, y: 20 + 2 + 0.5, depth: 1.5 });
  });

  it('still finds a one-pixel-thin structure, with no depth to spare, and nothing for an absent one', () => {
    const thin = interiorPixels(grid, 'a', 4);
    expect(thin.length).toBeGreaterThan(0);
    expect(thin[0].depth).toBe(0.5);
    expect(thin[0].y).toBe(20.5);
    expect(interiorPixels(grid, 'c', 4)).toEqual([]);
  });
});
