/**
 * B5: the left ventricle's section, checked against the served model itself (public/models/explorer).
 *
 * Reads the GLB from disk (read-only) and checks what the section depends on and what it shows:
 * - the asset is the one lvSection.ts was measured on, unchanged;
 * - the ventricle's mesh is one closed, consistently wound surface (needed for a correct stencil cap);
 * - the apex and long axis in lvSection.ts match the mesh;
 * - exact sections at the apical, mid-ventricular and basal positions have the shapes and areas that
 *   scripts/explorer/lv_section_axis.py measured independently (solid apex, ring round the cavity, opening at the base).
 */
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { sliceMesh } from '../src/lib/explorer/engine/slice';
import { LV_SECTION, longAxisToApex } from '../src/lib/explorer/lvSection';
import { HEART_MANIFEST } from '../src/lib/explorer/manifest';

const glbPath = join(__dirname, '..', 'public', HEART_MANIFEST.asset.url.replace(/^\//, ''));
const file = readFileSync(glbPath);

interface Gltf {
  nodes: { name?: string; mesh?: number; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }[];
  meshes: { primitives: { attributes: Record<string, number>; indices?: number; mode?: number }[] }[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string }[];
  bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number }[];
}

function parse(buffer: Buffer): { json: Gltf; bin: Buffer } {
  expect(buffer.toString('ascii', 0, 4)).toBe('glTF');
  let offset = 12;
  let json: Gltf | undefined;
  let bin: Buffer | undefined;
  while (offset < buffer.length) {
    const length = buffer.readUInt32LE(offset);
    const type = buffer.readUInt32LE(offset + 4);
    const chunk = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 0x4e4f534a) json = JSON.parse(chunk.toString('utf8')) as Gltf;
    if (type === 0x004e4942) bin = chunk;
    offset += 8 + length;
  }
  return { json: json!, bin: bin! };
}

function lvMesh() {
  const { json, bin } = parse(file);
  const node = json.nodes.find((n) => n.name === LV_SECTION.mesh && n.mesh !== undefined)!;
  expect(node.matrix ?? node.translation ?? node.rotation ?? node.scale).toBeUndefined();
  const primitives = json.meshes[node.mesh!].primitives;
  expect(primitives).toHaveLength(1);
  const read = (index: number) => {
    const accessor = json.accessors[index];
    const view = json.bufferViews[accessor.bufferView];
    const start = bin.byteOffset + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    const width = accessor.type === 'VEC3' ? 3 : 1;
    expect(view.byteStride === undefined || view.byteStride === width * 4 || accessor.componentType !== 5126).toBe(true);
    const copy = (n: number) => bin.buffer.slice(start, start + n);
    if (accessor.componentType === 5126) return new Float32Array(copy(accessor.count * width * 4));
    if (accessor.componentType === 5125) return new Uint32Array(copy(accessor.count * 4));
    if (accessor.componentType === 5123) return new Uint16Array(copy(accessor.count * 2));
    throw new Error(`unexpected component type ${accessor.componentType}`);
  };
  return { positions: read(primitives[0].attributes.POSITION) as Float32Array, index: read(primitives[0].indices!) };
}

const { positions, index } = lvMesh();
const axis = longAxisToApex();
const apex = LV_SECTION.apexM;

/** The section `mm` from the apex, kept side apical: plane n.x + c = 0 with n along the axis toward the apex. */
const sectionAt = (mm: number) => {
  const point = [0, 1, 2].map((i) => apex[i] - (axis[i] * mm) / 1000);
  const constant = -(axis[0] * point[0] + axis[1] * point[1] + axis[2] * point[2]);
  const r = sliceMesh(positions, index, axis, constant);
  return { ...r, wallMm2: r.solidArea * 1e6, holeMm2: r.holeArea * 1e6 };
};

describe('the served left ventricle, for the section (B5)', () => {
  it('is the asset the section was measured on', () => {
    const sha = createHash('sha256').update(file).digest('hex');
    expect(sha).toBe(LV_SECTION.assetSha256);
    expect(sha).toBe(HEART_MANIFEST.asset.sha256);
  });

  it('is one closed, consistently wound surface (every edge in exactly two triangles, in opposite directions)', () => {
    expect(positions.length / 3).toBe(4677);
    expect(index.length / 3).toBe(9350);
    const vertices = positions.length / 3;
    const directed = new Map<number, number>();
    for (let t = 0; t < index.length; t += 3) {
      for (let e = 0; e < 3; e++) {
        const a = index[t + e];
        const b = index[t + ((e + 1) % 3)];
        const key = a * vertices + b;
        directed.set(key, (directed.get(key) ?? 0) + 1);
      }
    }
    let boundary = 0;
    let inconsistent = 0;
    for (const [key, count] of directed) {
      if (count > 1) inconsistent += 1;
      const a = Math.floor(key / vertices);
      const b = key % vertices;
      if (!directed.has(b * vertices + a)) boundary += 1;
    }
    expect({ boundary, inconsistent }).toEqual({ boundary: 0, inconsistent: 0 });
    // Euler characteristic 2: one closed surface without handles.
    expect(vertices - directed.size / 2 + index.length / 3).toBe(2);
  });

  it('encloses a positive volume (wound outward)', () => {
    let volume = 0;
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t], index[t + 1], index[t + 2]].map((k) => [positions[3 * k], positions[3 * k + 1], positions[3 * k + 2]]);
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    expect(volume * 1e6).toBeCloseTo(121.6, 1);
  });

  it('has its apex at vertex 4070, the furthest point along the long axis, and the extent in lvSection.ts', () => {
    expect([positions[3 * 4070], positions[3 * 4070 + 1], positions[3 * 4070 + 2]]).toEqual([...apex].map(Math.fround));
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < positions.length; i += 3) {
      const depth = (apex[0] - positions[i]) * axis[0] + (apex[1] - positions[i + 1]) * axis[1] + (apex[2] - positions[i + 2]) * axis[2];
      min = Math.min(min, depth);
      max = Math.max(max, depth);
    }
    expect(min * 1000).toBeGreaterThan(-1e-6);
    expect(max * 1000).toBeCloseTo(LV_SECTION.extentMm, 1);
  });

  it.each([
    // mm from the apex, loops, solids, holes, wall mm², hole mm² (scripts/explorer/lv_section_axis.py)
    [8, 1, 1, 0, 617.82, 0],
    [22, 2, 1, 1, 1199.38, 141.06],
    [45, 2, 1, 1, 1561.85, 597.61],
    [75, 2, 1, 1, 1542.06, 1013.73],
    [93, 2, 2, 0, 568.58, 0],
  ])('at %s mm from the apex: %s loops, %s solid, %s holes, as measured independently', (mm, loops, solids, holes, wall, hole) => {
    const r = sectionAt(mm);
    expect([r.loops, r.solids, r.holes, r.openEnds]).toEqual([loops, solids, holes, 0]);
    expect(r.wallMm2).toBeCloseTo(wall, 1);
    expect(r.holeMm2).toBeCloseTo(hole, 1);
  });

  it('is solid near the apex, a ring round the cavity from 15 mm, and open where the cut meets the basal opening', () => {
    expect(sectionAt(LV_SECTION.cavityStartsMm - 0.5).holes).toBe(0);
    expect(sectionAt(LV_SECTION.cavityStartsMm).holes).toBe(1);
    expect(sectionAt(LV_SECTION.cutMeetsOpeningMm - 0.5).holes).toBe(1);
    expect(sectionAt(LV_SECTION.cutMeetsOpeningMm).holes).toBe(0);
    // Every position the slider can reach cuts the ventricle in closed loops.
    for (let mm = LV_SECTION.minMm; mm <= LV_SECTION.maxMm; mm += LV_SECTION.stepMm) {
      const r = sectionAt(mm);
      expect(r.openEnds).toBe(0);
      expect(r.solids).toBeGreaterThan(0);
    }
  });
});
