/**
 * B5: the cross-section's building blocks, on small closed meshes with known answers.
 * - slice.ts: exact plane sections (loops, solids, holes, areas) and their dependence on outward winding;
 * - section.ts: what gets clipped and capped (the left ventricle only), the stencil set-up, what a view ray really
 *   shows with the plane on, and how the plane moves (including reduced motion).
 */
import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  Raycaster,
  Vector3,
  AlwaysStencilFunc,
  BackSide,
  DecrementWrapStencilOp,
  EqualStencilFunc,
  FrontSide,
  IncrementWrapStencilOp,
  KeepStencilOp,
  NotEqualStencilFunc,
  ZeroStencilOp,
  type Material,
} from 'three';
import {
  CUT_FACE_COLOUR,
  SECTION_RENDER_ORDER,
  SECTION_TAU_MS,
  SectionCut,
  maskByCutFace,
  sectionHit,
  stepSectionPlane,
} from '../src/lib/explorer/engine/section';
import { sliceMesh } from '../src/lib/explorer/engine/slice';

/** An axis-aligned cube of half-size `a` (metres) centred at `c`, wound outward (or inward). Indexed, 8 vertices. */
function cube(a: number, outward = true, c: [number, number, number] = [0, 0, 0]) {
  const positions: number[] = [];
  for (let i = 0; i < 8; i++) positions.push(c[0] + (i & 1 ? a : -a), c[1] + (i & 2 ? a : -a), c[2] + (i & 4 ? a : -a));
  const quads = [
    [0, 2, 6, 4],
    [1, 3, 7, 5],
    [0, 1, 5, 4],
    [2, 3, 7, 6],
    [0, 1, 3, 2],
    [4, 5, 7, 6],
  ];
  const index: number[] = [];
  const p = (k: number) => new Vector3(positions[3 * k], positions[3 * k + 1], positions[3 * k + 2]);
  for (const [q0, q1, q2, q3] of quads) {
    for (const tri of [
      [q0, q1, q2],
      [q0, q2, q3],
    ]) {
      const [x, y, z] = tri.map(p);
      const normal = y.clone().sub(x).cross(z.clone().sub(x));
      const centre = x.clone().add(y).add(z).divideScalar(3).sub(new Vector3(...c));
      const facesOut = normal.dot(centre) > 0;
      index.push(...(facesOut === outward ? tri : [tri[0], tri[2], tri[1]]));
    }
  }
  return { positions, index };
}

/** Joins meshes into one indexed mesh. */
function join(...parts: { positions: number[]; index: number[] }[]) {
  const positions: number[] = [];
  const index: number[] = [];
  for (const part of parts) {
    const offset = positions.length / 3;
    positions.push(...part.positions);
    index.push(...part.index.map((i) => i + offset));
  }
  return { positions, index };
}

/** A hollow cube: 40 mm outside, a 20 mm cavity inside (inner surface wound toward the cavity). */
const shell = () => join(cube(0.02), cube(0.01, false));

const toMesh = ({ positions, index }: { positions: number[]; index: number[] }) => {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  const mesh = new Mesh<BufferGeometry, Material>(geometry, new MeshBasicMaterial({ side: DoubleSide }));
  mesh.updateMatrixWorld(true);
  return mesh;
};

const mm2 = (m2: number) => m2 * 1e6;

describe('sliceMesh (exact plane sections)', () => {
  it('cuts a solid cube into one solid square of the right area', () => {
    const { positions, index } = cube(0.02);
    const r = sliceMesh(positions, index, [0, 0, 1], 0);
    expect([r.loops, r.solids, r.holes, r.openEnds]).toEqual([1, 1, 0, 0]);
    expect(mm2(r.solidArea)).toBeCloseTo(1600, 6);
  });

  it('cuts a hollow wall into a ring: one solid, one hole, wall area = outer minus cavity', () => {
    const { positions, index } = shell();
    const r = sliceMesh(positions, index, [0, 0, 1], 0.005);
    expect([r.loops, r.solids, r.holes, r.openEnds]).toEqual([2, 1, 1, 0]);
    expect(mm2(r.solidArea)).toBeCloseTo(1600 - 400, 6);
    expect(mm2(r.holeArea)).toBeCloseTo(400, 6);
  });

  it('finds a point inside the wall material, on the plane', () => {
    const { positions, index } = shell();
    const r = sliceMesh(positions, index, [0, 0, 1], 0.005);
    const [x, y, z] = r.insidePoint!;
    expect(z).toBeCloseTo(-0.005, 9); // n.x + constant = 0
    const ring = Math.max(Math.abs(x), Math.abs(y));
    expect(ring).toBeGreaterThan(0.01);
    expect(ring).toBeLessThan(0.02);
  });

  it('counts separate pieces separately, and misses nothing outside the mesh', () => {
    const { positions, index } = join(cube(0.01, true, [-0.03, 0, 0]), cube(0.01, true, [0.03, 0, 0]));
    const r = sliceMesh(positions, index, [0, 0, 1], 0);
    expect([r.solids, r.holes]).toEqual([2, 0]);
    expect(mm2(r.solidArea)).toBeCloseTo(800, 6);
    expect(sliceMesh(positions, index, [0, 0, 1], -0.5).loops).toBe(0);
  });

  it('depends on outward winding: an inside-out surface reads as a hole', () => {
    const { positions, index } = cube(0.02, false);
    const r = sliceMesh(positions, index, [0, 0, 1], 0);
    expect([r.solids, r.holes]).toEqual([0, 1]);
  });

  it('reports a surface that is not closed instead of inventing a loop', () => {
    const { positions, index } = cube(0.02);
    // Remove one side triangle that the plane crosses.
    const crossing: number[] = [];
    for (let t = 0; t < index.length / 3; t++) {
      const zs = [0, 1, 2].map((k) => positions[3 * index[3 * t + k] + 2]);
      if (Math.min(...zs) < 0 && Math.max(...zs) > 0) crossing.push(t);
    }
    const open = index.filter((_, i) => Math.floor(i / 3) !== crossing[0]);
    expect(sliceMesh(positions, open, [0, 0, 1], 0).openEnds).toBeGreaterThan(0);
  });

  it('only reads the geometry', () => {
    const { positions, index } = shell();
    const before = [...positions];
    sliceMesh(positions, index, [0, 0, 1], 0.005);
    expect(positions).toEqual(before);
  });
});

describe('SectionCut: scope and stencil set-up', () => {
  const make = () => {
    const mesh = toMesh(shell());
    mesh.name = 'VH_M_heart_left_ventricle';
    const material = new MeshPhysicalMaterial();
    const idMaterial = new MeshBasicMaterial();
    idMaterial.color.setRGB(0.5, 0.25, 0);
    mesh.material = material;
    const other = new MeshPhysicalMaterial();
    const cut = new SectionCut({
      meshes: [mesh],
      materials: [material],
      idMaterials: [idMaterial],
      idColour: idMaterial.color,
      centre: new Vector3(),
      radius: 0.035,
    });
    return { cut, mesh, material, idMaterial, other };
  };

  it("clips only the ventricle's own materials, shadows included, and starts with the plane parked", () => {
    const { cut, material, idMaterial, other } = make();
    expect(material.clippingPlanes).toEqual([cut.plane]);
    expect(material.clippingPlanes![0]).toBe(cut.plane);
    expect(material.clipShadows).toBe(true);
    expect(idMaterial.clippingPlanes![0]).toBe(cut.plane);
    expect(other.clippingPlanes).toBeNull();
    expect(cut.isActive).toBe(false);
    expect(cut.group.visible).toBe(false);
    // Parked: every point of a heart-sized model is on the kept side.
    for (const p of [new Vector3(-0.2, -0.2, -0.2), new Vector3(0.2, 0.2, 0.2)]) {
      expect(cut.plane.distanceToPoint(p)).toBeGreaterThan(0);
    }
  });

  it('counts back faces up and front faces down through the clipped mesh, without colour or depth', () => {
    const { cut, mesh } = make();
    const passes = cut.group.children.filter((child) => child.name.endsWith(':section-count')) as Mesh[];
    expect(passes).toHaveLength(2);
    for (const pass of passes) {
      expect(pass.geometry).toBe(mesh.geometry); // shared, not copied
      expect(pass.renderOrder).toBe(SECTION_RENDER_ORDER.count);
      const m = pass.material as MeshBasicMaterial;
      expect([m.colorWrite, m.depthWrite, m.depthTest, m.stencilWrite, m.stencilFunc]).toEqual([
        false,
        false,
        false,
        true,
        AlwaysStencilFunc,
      ]);
      expect(m.clippingPlanes![0]).toBe(cut.plane);
    }
    const bySide = new Map(passes.map((pass) => [(pass.material as MeshBasicMaterial).side, pass.material as MeshBasicMaterial]));
    expect(bySide.get(BackSide)!.stencilZPass).toBe(IncrementWrapStencilOp);
    expect(bySide.get(FrontSide)!.stencilZPass).toBe(DecrementWrapStencilOp);
  });

  it('draws the cut face only where the count is not zero, in one neutral colour, after the count', () => {
    const { cut } = make();
    const cap = cut.group.children.find((child) => child.name === 'lv-section:cut-face') as Mesh;
    const m = cap.material as MeshBasicMaterial;
    expect(cap.renderOrder).toBe(SECTION_RENDER_ORDER.cap);
    expect(cap.renderOrder).toBeGreaterThan(SECTION_RENDER_ORDER.count);
    expect([m.stencilWrite, m.stencilFunc, m.stencilRef]).toEqual([true, NotEqualStencilFunc, 0]);
    expect(m.stencilZFail).toBe(ZeroStencilOp); // hidden behind the wall: not a cut face for the ghost mask
    expect(m.stencilZPass).toBe(KeepStencilOp);
    expect(m.clippingPlanes).toBeNull(); // the face itself lies on the plane
    expect(m.color.getHexString()).toBe(new Color(CUT_FACE_COLOUR).getHexString());
    expect(cap.castShadow).toBe(false);
  });

  it('caps several closed sets one after another, each in its own colour, clearing the count after each', () => {
    const a = toMesh(shell());
    const b = toMesh(shell());
    const cut = new SectionCut({
      meshes: [a, b],
      materials: [],
      idMaterials: [],
      idColour: new Color(0.5, 0.25, 0),
      centre: new Vector3(),
      radius: 0.035,
      capGroups: [
        { name: 'myocardium', meshes: [a], colour: '#7c3731' },
        { name: 'fat', meshes: [b], colour: '#d6b26c' },
      ],
    });
    const caps = cut.group.children.filter((child) => child.name.startsWith('lv-section:cut-face')) as Mesh[];
    expect(caps.map((c) => c.name)).toEqual(['lv-section:cut-face:myocardium', 'lv-section:cut-face:fat']);
    const counts = cut.group.children.filter((child) => child.name.endsWith(':section-count')) as Mesh[];
    // each set is counted just before its own cap
    expect(counts.filter((p) => p.geometry === a.geometry).every((p) => p.renderOrder === 1)).toBe(true);
    expect(counts.filter((p) => p.geometry === b.geometry).every((p) => p.renderOrder === 3)).toBe(true);
    expect(caps.map((c) => c.renderOrder)).toEqual([2, 4]);
    for (const cap of caps) expect((cap.material as MeshBasicMaterial).stencilZPass).toBe(ZeroStencilOp);
    expect((caps[1].material as MeshBasicMaterial).color.getHexString()).toBe(new Color('#d6b26c').getHexString());
    cut.set(new Vector3(0, 0, 1), new Vector3());
    expect(caps[0].quaternion.equals(caps[1].quaternion)).toBe(true);
    cut.useIdMaterial(true);
    expect(caps[0].material).toBe(caps[1].material);
  });

  it('puts the plane through the given point, keeps the apical side, and faces the cap toward the viewer', () => {
    const { cut } = make();
    const normal = new Vector3(0, 0, 1);
    cut.set(normal, new Vector3(0, 0, 0.005));
    expect(cut.isActive).toBe(true);
    expect(cut.group.visible).toBe(true);
    expect(cut.plane.distanceToPoint(new Vector3(0, 0, 0.005))).toBeCloseTo(0, 12);
    expect(cut.plane.distanceToPoint(new Vector3(0, 0, 0.02))).toBeGreaterThan(0); // kept
    expect(cut.plane.distanceToPoint(new Vector3(0, 0, -0.02))).toBeLessThan(0); // removed
    const cap = cut.group.children.find((child) => child.name === 'lv-section:cut-face') as Mesh;
    const capNormal = new Vector3(0, 0, 1).applyQuaternion(cap.quaternion);
    expect(capNormal.dot(normal)).toBeCloseTo(-1, 9);
    expect(cut.plane.distanceToPoint(cap.position)).toBeCloseTo(0, 12);
    cut.set(null);
    expect(cut.isActive).toBe(false);
    expect(cut.group.visible).toBe(false);
  });

  it('uses the flat ID colour for the cut face in the ID render, and back', () => {
    const { cut } = make();
    const cap = cut.group.children.find((child) => child.name === 'lv-section:cut-face') as Mesh;
    const shaded = cap.material;
    cut.useIdMaterial(true);
    const id = cap.material as MeshBasicMaterial;
    expect(id).not.toBe(shaded);
    expect([id.color.r, id.color.g, id.color.b]).toEqual([0.5, 0.25, 0]);
    expect(id.stencilFunc).toBe(NotEqualStencilFunc);
    cut.useIdMaterial(false);
    expect(cap.material).toBe(shaded);
  });

  it('keeps other structures off the cut face with a read-only stencil test, and lets them go again', () => {
    const material = new MeshPhysicalMaterial();
    maskByCutFace(material, true);
    expect([material.stencilWrite, material.stencilFunc, material.stencilRef, material.stencilWriteMask]).toEqual([
      true,
      EqualStencilFunc,
      0,
      0,
    ]);
    maskByCutFace(material, false);
    expect(material.stencilWrite).toBe(false);
  });

  it('disposes everything it created', () => {
    const { cut } = make();
    const materials = cut.materials();
    const disposed = materials.map((material) => jest.spyOn(material, 'dispose'));
    cut.dispose();
    for (const spy of disposed) expect(spy).toHaveBeenCalled();
  });
});

describe('sectionHit: what a view ray shows with the plane on', () => {
  const mesh = toMesh(shell());
  const raycaster = new Raycaster();
  const cast = (origin: [number, number, number], direction: [number, number, number]) => {
    raycaster.set(new Vector3(...origin), new Vector3(...direction).normalize());
    return raycaster.intersectObject(mesh, false);
  };
  const { cut } = (() => {
    const c = new SectionCut({
      meshes: [mesh],
      materials: [new MeshPhysicalMaterial()],
      idMaterials: [new MeshBasicMaterial()],
      idColour: new Color(),
      centre: new Vector3(),
      radius: 0.035,
    });
    c.set(new Vector3(0, 0, 1), new Vector3(0, 0, 0));
    return { cut: c };
  })();
  const isLv = () => true;

  it('shows the cut face where the ray crosses the plane inside the wall', () => {
    const hits = cast([0.015, 0, -1], [0, 0, 1]);
    const hit = sectionHit(hits, raycaster.ray, cut.plane, isLv)!;
    expect(hit.point.z).toBeCloseTo(0, 9);
    expect(hit.distance).toBeCloseTo(1, 9);
    expect(hit.face!.normal.z).toBeCloseTo(-1, 9); // faces the viewer
  });

  it('keeps the cavity open: through the cavity the ray reaches the inner wall beyond the plane', () => {
    const hits = cast([0, 0, -1], [0, 0, 1]);
    const hit = sectionHit(hits, raycaster.ray, cut.plane, isLv)!;
    expect(hit.point.z).toBeCloseTo(0.01, 9);
  });

  it('ignores geometry the plane has removed', () => {
    const removedOnly = cut.plane.clone().set(new Vector3(0, 0, 1), -0.5); // keeps z >= 0.5 only
    const hits = cast([0.015, 0, -1], [0, 0, 1]);
    expect(hits.length).toBeGreaterThan(0);
    expect(sectionHit(hits, raycaster.ray, removedOnly, isLv)).toBeUndefined();
  });

  it('from the kept side, shows the outer surface as usual', () => {
    const hits = cast([0.015, 0, 1], [0, 0, -1]);
    expect(sectionHit(hits, raycaster.ray, cut.plane, isLv)).toBe(hits[0]);
  });

  it('changes nothing without a plane, or for structures that are not clipped', () => {
    const hits = cast([0.015, 0, -1], [0, 0, 1]);
    expect(sectionHit(hits, raycaster.ray, null, isLv)).toBe(hits[0]);
    expect(sectionHit(hits, raycaster.ray, cut.plane, () => false)).toBe(hits[0]);
  });
});

describe('stepSectionPlane: moving the plane', () => {
  it('eases toward the target and settles exactly on it', () => {
    let mm = 102;
    let frames = 0;
    let moving = true;
    while (moving && frames < 200) {
      ({ mm, moving } = stepSectionPlane(mm, 45, 1000 / 60, false));
      frames += 1;
    }
    expect(mm).toBe(45);
    // About four time constants at 60 frames per second, give or take.
    expect(frames * (1000 / 60)).toBeGreaterThan(3 * SECTION_TAU_MS);
    expect(frames * (1000 / 60)).toBeLessThan(10 * SECTION_TAU_MS);
  });

  it('moves part of the way each frame, never past the target', () => {
    const { mm, moving } = stepSectionPlane(100, 50, SECTION_TAU_MS, false);
    expect(moving).toBe(true);
    expect(mm).toBeCloseTo(50 + 50 * Math.exp(-1), 9);
  });

  it('can be turned around mid-way (a section being removed comes straight back)', () => {
    let { mm } = stepSectionPlane(45, 102, 60, false);
    expect(mm).toBeGreaterThan(45);
    const turned = stepSectionPlane(mm, 45, 60, false);
    expect(turned.mm).toBeLessThan(mm);
    mm = turned.mm;
    expect(mm).toBeGreaterThan(45);
  });

  it('jumps straight to the target with reduced motion', () => {
    expect(stepSectionPlane(102, 45, 16, true)).toEqual({ mm: 45, moving: false });
    expect(stepSectionPlane(45, 102, 0, true)).toEqual({ mm: 102, moving: false });
  });
});
