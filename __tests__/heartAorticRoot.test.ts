/**
 * @jest-environment node
 *
 * The aortic root is the HRA v1.2 source mesh VH_M_aortic_valve, restored unchanged as one selectable structure.
 * These checks read the served model file itself: the mesh is there under its source name, its triangles are the
 * source's triangles in the source's order, its position is the source position minus the one whole-model offset,
 * and its surface still has the source's open rims and wall openings (nothing filled or remeshed). They also check
 * the provenance records, that the model rebuilds byte for byte from the pinned sources (when those are available),
 * and that the previous model can still be recovered from Git history (when the history is available).
 */
import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { HEART_MANIFEST } from '../src/lib/explorer/manifest';

const ROOT = path.join(__dirname, '..');
const bytes = readFileSync(path.join(ROOT, 'public', HEART_MANIFEST.asset.url));
const jsonLength = bytes.readUInt32LE(12);
const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8')) as {
  nodes: { name: string; mesh?: number; extras?: Record<string, unknown> }[];
  meshes: { name: string; primitives: { attributes: { POSITION: number }; indices: number }[] }[];
  accessors: { bufferView: number; componentType: number; count: number; byteOffset?: number }[];
  bufferViews: { byteOffset?: number; byteLength: number }[];
};
const binStart = 20 + jsonLength + 8;

function accessor(index: number): Float32Array | Uint16Array | Uint32Array {
  const a = gltf.accessors[index];
  const view = gltf.bufferViews[a.bufferView];
  const offset = binStart + (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const copy = (n: number) => bytes.buffer.slice(bytes.byteOffset + offset, bytes.byteOffset + offset + n);
  if (a.componentType === 5126) return new Float32Array(copy(a.count * 12));
  if (a.componentType === 5123) return new Uint16Array(copy(a.count * 2));
  if (a.componentType === 5125) return new Uint32Array(copy(a.count * 4));
  throw new Error(`unexpected component type ${a.componentType}`);
}

function meshData(name: string) {
  const mesh = gltf.meshes.find((m) => m.name === name);
  if (!mesh) throw new Error(`${name} is not in the model`);
  const prim = mesh.primitives[0];
  return { positions: accessor(prim.attributes.POSITION) as Float32Array, indices: accessor(prim.indices) };
}

const ROOT_MESH = 'VH_M_aortic_valve';
const aorticRoot = HEART_MANIFEST.structures.find((s) => s.id === 'aortic-root')!;
const preserved = HEART_MANIFEST.preservedMeshes.find((p) => p.mesh === ROOT_MESH)!;
const report = JSON.parse(
  readFileSync(path.join(ROOT, 'scripts', 'explorer', 'heart-male.v1.build-report.json'), 'utf8')
) as { checks: { junctions: { a: string; b: string; gapMm: number; limitMm: number }[] } };
const buildScript = readFileSync(path.join(ROOT, 'scripts', 'explorer', 'build_heart_asset.py'), 'utf8');

describe('aortic root: restored source mesh', () => {
  it('is in the model under its original HRA mesh name', () => {
    const node = gltf.nodes.find((n) => n.name === ROOT_MESH);
    expect(node?.mesh).toBeDefined();
    expect(gltf.meshes[node!.mesh!].name).toBe(ROOT_MESH);
    expect(node!.extras).toMatchObject({
      sourceFile: 'VH_M_Heart.glb',
      sourceVersion: 'v1.2',
      sourceMesh: ROOT_MESH,
      sourceLabel: 'aortic valve',
      sourceOntologyId: 'UBERON:0002137',
      structureId: 'aortic-root',
    });
  });

  it('is mapped as one selectable great vessel that keeps the source name and its limits', () => {
    expect(aorticRoot).toMatchObject({
      name: 'Aortic root',
      category: 'great-vessel',
      meshes: [ROOT_MESH],
      source: 'heart',
      liftMm: 0,
      sourceLabels: [{ mesh: ROOT_MESH, label: 'aortic valve', ontologyId: 'UBERON:0002137' }],
    });
    expect(aorticRoot.note).toMatch(/educational interpretation of the source mesh labelled "aortic valve"/);
    expect(aorticRoot.note).toMatch(/cusps and sinuses are not separately resolved/);
    expect(aorticRoot.note).toMatch(/has not been confirmed/);
    expect(aorticRoot.note).toMatch(/Not reviewed by a qualified anatomist/);
    expect(HEART_MANIFEST.excluded.flatMap((e) => e.meshes)).not.toContain(ROOT_MESH);
    expect(HEART_MANIFEST.structures.filter((s) => s.meshes.includes(ROOT_MESH))).toHaveLength(1);
  });

  it('has exactly the source triangles, in the source order', () => {
    const { positions, indices } = meshData(ROOT_MESH);
    expect(preserved.sourceFile).toBe('VH_M_Heart.glb');
    expect(preserved.sourceSha256).toBe('b1237e7e765178e9357fd2ea7ccf19d55d0bf9ca55e187886635febe28244c70');
    expect(preserved.source.vertices).toBe(1372);
    expect(preserved.source.triangles).toBe(2680);
    expect(positions.length / 3).toBe(preserved.source.vertices);
    expect(indices.length / 3).toBe(preserved.source.triangles);
    const asUint32 = Buffer.from(Uint32Array.from(indices).buffer);
    expect(createHash('sha256').update(asUint32).digest('hex')).toBe(preserved.source.indicesSha256);
    expect(preserved.derivedIndicesSha256).toBe(preserved.source.indicesSha256);
  });

  it('sits where the source puts it, moved only by the whole-model offset', () => {
    const { positions } = meshData(ROOT_MESH);
    const offset = HEART_MANIFEST.asset.sourceOffsetM;
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < positions.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const v = positions[i + k] + offset[k];
        min[k] = Math.min(min[k], v);
        max[k] = Math.max(max[k], v);
      }
    }
    for (let k = 0; k < 3; k++) {
      expect(Math.abs(min[k] - preserved.sourceBoundsM.min[k])).toBeLessThan(1e-6);
      expect(Math.abs(max[k] - preserved.sourceBoundsM.max[k])).toBeLessThan(1e-6);
    }
    expect(preserved.maxPositionChangeAfterTranslationM).toBeLessThan(1e-6);
    // The same offset as every other structure: the source frame of the 31 earlier structures is unchanged.
    expect(offset).toEqual([0.018727, 0.476089, 0.037581]);
  });

  it('keeps its open rims and wall openings: no hole filled, nothing remeshed', () => {
    const { positions, indices } = meshData(ROOT_MESH);
    // Weld exact duplicates, then count edges used by one triangle (open boundary) or by more than two.
    const key = (i: number) => `${positions[3 * i]},${positions[3 * i + 1]},${positions[3 * i + 2]}`;
    const ids = new Map<string, number>();
    const welded = Array.from({ length: positions.length / 3 }, (_, i) => {
      const k = key(i);
      if (!ids.has(k)) ids.set(k, ids.size);
      return ids.get(k)!;
    });
    const edges = new Map<string, number>();
    for (let t = 0; t < indices.length; t += 3) {
      const tri = [welded[indices[t]], welded[indices[t + 1]], welded[indices[t + 2]]];
      for (let e = 0; e < 3; e++) {
        const [a, b] = [tri[e], tri[(e + 1) % 3]].sort((x, y) => x - y);
        edges.set(`${a}-${b}`, (edges.get(`${a}-${b}`) ?? 0) + 1);
      }
    }
    const counts = [...edges.values()];
    expect(counts.filter((c) => c === 1)).toHaveLength(preserved.boundaryEdges);
    expect(preserved.boundaryEdges).toBe(72);
    expect(counts.filter((c) => c > 2)).toHaveLength(0);
    // Euler characteristic V - E + F = -4 with two boundary loops: genus 2, i.e. the two openings through the wall.
    expect(ids.size - edges.size + indices.length / 3).toBe(-4);
  });

  it('records the measured relations to the aorta, the left ventricle and the coronary stems', () => {
    const gap = (a: string, b: string) => report.checks.junctions.find((j) => j.a === a && j.b === b)!;
    expect(gap(ROOT_MESH, 'VH_M_ascending_aorta').gapMm).toBeLessThanOrEqual(0.05);
    expect(gap(ROOT_MESH, 'VH_M_heart_left_ventricle').gapMm).toBeLessThanOrEqual(0.5);
    expect(gap('VH_M_left_coronary_artery', ROOT_MESH).gapMm).toBeLessThanOrEqual(0.5);
    expect(gap('VH_M_right_coronary_artery', ROOT_MESH).gapMm).toBeLessThanOrEqual(0.5);
    for (const j of report.checks.junctions) expect(j.gapMm).toBeLessThanOrEqual(j.limitMm);
  });
});

describe('labels and provenance', () => {
  it('keeps the source label of every mapped mesh in the manifest and the model file', () => {
    const nodes = new Map(gltf.nodes.filter((n) => n.mesh !== undefined).map((n) => [n.name, n]));
    for (const s of HEART_MANIFEST.structures) {
      expect(s.sourceLabels.map((l) => l.mesh)).toEqual(s.meshes);
      for (const l of s.sourceLabels) {
        expect(l.label.length).toBeGreaterThan(0);
        expect(l.ontologyId).toMatch(/^(UBERON|FMA):\d+$/);
        expect(nodes.get(l.mesh)?.extras).toMatchObject({ sourceLabel: l.label, sourceOntologyId: l.ontologyId });
      }
    }
  });

  it('records the two display-name corrections and leaves the source labels traceable', () => {
    const lad = HEART_MANIFEST.structures.find((s) => s.id === 'left-anterior-descending-artery')!;
    expect(lad.name).toBe('Left anterior descending artery');
    expect(lad.sourceLabels).toEqual([
      {
        mesh: 'VH_M_left_anterior_descending_artery',
        label: 'Anterior descending branch of left pulmonary artery',
        ontologyId: 'FMA:8636',
      },
    ]);
    expect(HEART_MANIFEST.displayCorrections.map((c) => [c.structureId, c.mesh, c.label, c.displayName])).toEqual([
      ['aortic-root', ROOT_MESH, 'aortic valve', 'Aortic root'],
      [
        'left-anterior-descending-artery',
        'VH_M_left_anterior_descending_artery',
        'Anterior descending branch of left pulmonary artery',
        'Left anterior descending artery',
      ],
    ]);
    const mods = HEART_MANIFEST.modifications.join(' ');
    expect(mods).toMatch(/Restored the heart object's mesh VH_M_aortic_valve unchanged/);
    expect(mods).toMatch(/Display names differ from the source labels/);
  });

  it('pins the same source files in the build script and the manifest', () => {
    for (const source of HEART_MANIFEST.sources as unknown as { sha256: string; version: string }[]) {
      expect(source.version).toBe('v1.2');
      expect(buildScript).toContain(`"sha256": "${source.sha256}"`);
    }
  });
});

describe('reproducible build', () => {
  // The pinned HRA sources are not stored in the repository. Point HRA_SOURCE_DIR at a directory holding
  // VH_M_Heart.glb and VH_M_Blood_Vasculature.glb (verified by hash) to rebuild and compare byte for byte.
  const sourceDir = process.env.HRA_SOURCE_DIR;
  const run = sourceDir ? it : it.skip;
  run(
    'rebuilds the model, manifest and report byte for byte from the pinned sources',
    () => {
      const out = execFileSync(
        process.env.PYTHON ?? 'python',
        ['-I', path.join(ROOT, 'scripts', 'explorer', 'build_heart_asset.py'), '--source-dir', sourceDir!, '--check'],
        { cwd: ROOT, encoding: 'utf8' }
      );
      expect(out).toContain(`reproducibility check passed: ${path.basename(HEART_MANIFEST.asset.url)}`);
    },
    600000
  );
});

describe('previous model', () => {
  const previous = HEART_MANIFEST.previousAssets;

  it('is recorded and no longer served', () => {
    expect(previous).toHaveLength(1);
    expect(previous[0]).toMatchObject({
      url: '/models/explorer/heart-male.90a8203eb7.glb',
      sha256: '90a8203eb72fb668e7a33a088560ed01c8754b54aa9abdf3f169908050743519',
      structures: 31,
    });
    expect(existsSync(path.join(ROOT, 'public', previous[0].url))).toBe(false);
    expect(previous[0].url).not.toBe(HEART_MANIFEST.asset.url);
  });

  // CI checks out a single commit; the history check runs wherever the full history is present.
  const git = (...args: string[]) => execFileSync('git', args, { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
  let historyAvailable = false;
  try {
    historyAvailable =
      git('rev-parse', '--is-shallow-repository').toString().trim() === 'false' &&
      previous.every((p) => {
        git('cat-file', '-e', `${p.lastIn}^{commit}`);
        return true;
      });
  } catch {
    historyAvailable = false;
  }
  (historyAvailable ? it : it.skip)('can be recovered byte for byte from Git history', () => {
    for (const p of previous) {
      for (const commit of [p.introducedIn, p.lastIn]) {
        const blob = git('show', `${commit}:public${p.url}`);
        expect(blob.length).toBe(p.bytes);
        expect(createHash('sha256').update(blob).digest('hex')).toBe(p.sha256);
      }
    }
  });
});
