/**
 * @jest-environment node
 *
 * The Explorer's mapping manifest must match the model file it points to: same hash, every mapped mesh present
 * under its original HRA name, nothing excluded sneaking in, and each node tagged with the structure it belongs to.
 */
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import path from 'path';
import { HEART_MANIFEST } from '../src/lib/explorer/manifest';

interface GltfNode {
  name: string;
  mesh?: number;
  extras?: { sourceMesh?: string; structureId?: string; sourceFile?: string };
}

const file = path.join(__dirname, '..', 'public', HEART_MANIFEST.asset.url);
const bytes = readFileSync(file);
const jsonLength = bytes.readUInt32LE(12);
const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8')) as {
  asset: { copyright?: string; extras?: { license?: string } };
  nodes: GltfNode[];
  meshes: { name: string }[];
};
const meshNodes = gltf.nodes.filter((n) => n.mesh !== undefined);

describe('heart explorer manifest', () => {
  it('points at the model it was built from', () => {
    expect(bytes.subarray(0, 4).toString('latin1')).toBe('glTF');
    expect(bytes.length).toBe(HEART_MANIFEST.asset.bytes);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(HEART_MANIFEST.asset.sha256);
    expect(path.basename(file)).toContain(HEART_MANIFEST.asset.sha256.slice(0, 10));
  });

  it('keeps the 31 earlier structures and adds the aortic root, 32 in all', () => {
    const earlier = [
      'right-atrium', 'left-atrium', 'right-ventricle', 'left-ventricle', 'ascending-aorta', 'aortic-arch',
      'brachiocephalic-trunk', 'left-common-carotid-artery', 'left-subclavian-artery', 'pulmonary-trunk',
      'right-pulmonary-artery', 'left-pulmonary-artery', 'right-superior-pulmonary-vein',
      'right-inferior-pulmonary-vein', 'left-superior-pulmonary-vein', 'left-inferior-pulmonary-vein',
      'superior-vena-cava', 'inferior-vena-cava', 'left-coronary-artery', 'left-anterior-descending-artery',
      'diagonal-branches', 'right-coronary-artery', 'right-marginal-artery', 'posterior-descending-artery',
      'coronary-sinus', 'great-cardiac-vein', 'middle-cardiac-vein', 'small-cardiac-vein',
      'posterior-vein-of-left-ventricle', 'oblique-vein-of-left-atrium', 'anterior-cardiac-vein',
    ];
    expect(earlier).toHaveLength(31);
    const ids = HEART_MANIFEST.structures.map((s) => s.id);
    expect(ids).toHaveLength(32);
    expect([...ids].sort()).toEqual([...earlier, 'aortic-root'].sort());
  });

  it('gives every structure a unique id and name', () => {
    const ids = HEART_MANIFEST.structures.map((s) => s.id);
    const names = HEART_MANIFEST.structures.map((s) => s.name);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(names).size).toBe(names.length);
    for (const id of ids) expect(id).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });

  it('maps exactly the meshes in the model, each to one structure, under its original HRA name', () => {
    const mapped = HEART_MANIFEST.structures.flatMap((s) => s.meshes);
    expect(new Set(mapped).size).toBe(mapped.length);
    expect(meshNodes.map((n) => n.name).sort()).toEqual([...mapped].sort());
    expect(gltf.meshes.map((m) => m.name).sort()).toEqual([...mapped].sort());
    for (const name of mapped) expect(name).toMatch(/^VH_M_/);
  });

  it('tags each model node with its source mesh and structure', () => {
    const owner = new Map(HEART_MANIFEST.structures.flatMap((s) => s.meshes.map((m) => [m, s.id] as const)));
    for (const node of meshNodes) {
      expect(node.extras?.sourceMesh).toBe(node.name);
      expect(node.extras?.structureId).toBe(owner.get(node.name));
      expect(node.extras?.sourceFile).toMatch(/^VH_M_(Heart|Blood_Vasculature)\.glb$/);
    }
  });

  it('leaves out excluded meshes and records why', () => {
    const present = new Set(meshNodes.map((n) => n.name));
    for (const entry of HEART_MANIFEST.excluded) {
      expect(entry.reason.length).toBeGreaterThan(20);
      for (const mesh of entry.meshes) expect(present.has(mesh)).toBe(false);
    }
    const circumflex = HEART_MANIFEST.excluded.find((e) => /circumflex/i.test(e.name));
    expect(circumflex?.meshes).toEqual([]);
    expect(HEART_MANIFEST.structures.some((s) => /circumflex|marginal branch/i.test(s.name))).toBe(false);
  });

  it('carries the CC BY 4.0 attribution and an unreviewed status', () => {
    expect(gltf.asset.copyright).toMatch(/CC BY 4\.0/);
    expect(gltf.asset.extras?.license).toBe('CC BY 4.0');
    for (const source of HEART_MANIFEST.sources) {
      expect(source.license).toBe('CC BY 4.0');
      expect(source.doi).toMatch(/^https:\/\/doi\.org\/10\.48539\//);
      expect(source.creators.length).toBeGreaterThan(0);
    }
    expect(HEART_MANIFEST.review.status).toBe('not-reviewed');
  });

  it('does not lift surface vessels or the aortic root away from the heart', () => {
    for (const s of HEART_MANIFEST.structures) {
      if (s.category === 'coronary-artery' || s.category === 'cardiac-vein' || s.id === 'aortic-root') {
        expect(s.liftMm).toBe(0);
      } else expect(s.liftMm).toBeLessThanOrEqual(2);
    }
  });
});
