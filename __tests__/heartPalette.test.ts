/**
 * One colour source for the 3D model and the structure list (palette.ts), with the approved Phase 2B values, and the
 * lighting and material settings (look.ts) the engine reads. The rendered result is checked in the browser
 * (the browser); here the sources and their wiring are pinned.
 */
import fs from 'fs';
import path from 'path';
import { PALETTE, colourRole, structureColour } from '../src/lib/explorer/engine/palette';
import { LOOK, darkensInnerWalls, keyLightDirection, materialSettings } from '../src/lib/explorer/engine/look';
import { ANATOMY_V3_MANIFEST } from '../src/lib/explorer/manifest';

const read = (file: string) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

// The approved illustrative palette, per structure (the values the engine used before the shared source existed).
const APPROVED: Record<string, string> = {
  'right-atrium': '#9d5149',
  'left-atrium': '#94473f',
  'right-ventricle': '#8b4039',
  'left-ventricle': '#7e3732',
  'ascending-aorta': '#c4675d',
  'aortic-arch': '#c4675d',
  'brachiocephalic-trunk': '#c4675d',
  'left-common-carotid-artery': '#c4675d',
  'left-subclavian-artery': '#c4675d',
  'pulmonary-trunk': '#5c6f9e',
  'right-pulmonary-artery': '#5c6f9e',
  'left-pulmonary-artery': '#5c6f9e',
  'right-superior-pulmonary-vein': '#b95a50',
  'right-inferior-pulmonary-vein': '#b95a50',
  'left-superior-pulmonary-vein': '#b95a50',
  'left-inferior-pulmonary-vein': '#b95a50',
  'superior-vena-cava': '#5c6f9e',
  'inferior-vena-cava': '#5c6f9e',
  'left-anterior-descending-artery': '#cf4538',
  'diagonal-branches': '#cf4538',
  'right-coronary-artery': '#cf4538',
  'posterior-descending-artery': '#cf4538',
  'coronary-sinus': '#6d64a6',
  'great-cardiac-vein': '#6d64a6',
  'middle-cardiac-vein': '#6d64a6',
  'small-cardiac-vein': '#6d64a6',
  'posterior-vein-of-left-ventricle': '#6d64a6',
  'oblique-vein-of-left-atrium': '#6d64a6',
};

/** Without the natural tissue colours the heart in use brings along (structure.colour): the convention underneath. */
const STRUCTURES = ANATOMY_V3_MANIFEST.structures.map((s) => ({ ...s, colour: undefined }));

describe('shared colour palette', () => {
  it('gives the chambers and vessels their approved colours', () => {
    const colours = new Map(STRUCTURES.map((s) => [s.id, structureColour(s)]));
    for (const [id, colour] of Object.entries(APPROVED)) expect([id, colours.get(id)]).toEqual([id, colour]);
  });

  it('keeps arteries, deoxygenated great vessels, pulmonary veins and cardiac veins apart', () => {
    const colourOf = (role: string) =>
      new Set(STRUCTURES.filter((s) => colourRole(s) === role).map((s) => structureColour(s)));
    const roles = ['systemicArtery', 'deoxygenatedVessel', 'pulmonaryVein', 'coronaryArtery', 'cardiacVein'];
    for (const role of roles) expect(colourOf(role).size).toBe(1);
    const distinct = new Set(roles.map((role) => [...colourOf(role)][0]));
    expect(distinct.size).toBe(roles.length);
    for (const chamber of Object.values(PALETTE.chamber)) expect(distinct.has(chamber)).toBe(false);
  });

  it('is the only colour table: the engine reads it', () => {
    const engine = read('src/lib/explorer/engine/HeartViewerEngine.ts');
    expect(engine).toMatch(/new Color\(structureColour\(structure\)\)/);
    // No structure colours of its own (hex literals) left in the engine.
    expect(engine.match(/["'`]#[0-9a-f]{6}["'`]/gi)).toBeNull();
  });
});

describe('lighting and materials', () => {
  it('places the key light about 50° left of and 40° above the view direction', () => {
    const [x, y, z] = keyLightDirection();
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 10);
    expect((Math.atan2(-x, z) * 180) / Math.PI).toBeCloseTo(LOOK.key.azimuthLeftDeg, 6);
    expect((Math.asin(y) * 180) / Math.PI).toBeCloseTo(LOOK.key.elevationDeg, 6);
    expect(x).toBeLessThan(0);
    expect(y).toBeGreaterThan(0);
  });

  it('uses softer, less plastic materials than the checkpoint', () => {
    expect(materialSettings('chamber')).toMatchObject({ roughness: 0.6, clearcoat: 0.15 });
    for (const category of ['great-vessel', 'coronary-artery', 'cardiac-vein'] as const) {
      expect(materialSettings(category).clearcoat).toBe(0.3);
    }
  });

  it('darkens inner walls only where the source winding was checked and openings are visible', () => {
    const darkened = ANATOMY_V3_MANIFEST.structures.filter(darkensInnerWalls).map((s) => s.category);
    expect(new Set(darkened)).toEqual(new Set(['chamber', 'great-vessel']));
    for (const s of ANATOMY_V3_MANIFEST.structures.filter((s) => s.category === 'coronary-artery' || s.category === 'cardiac-vein')) {
      expect(darkensInnerWalls(s)).toBe(false);
    }
    expect(LOOK.innerWallShade).toBeGreaterThan(0);
    expect(LOOK.innerWallShade).toBeLessThan(1);
  });

  it('casts shadows from the key light only and leaves them out of the ID render', () => {
    const engine = read('src/lib/explorer/engine/HeartViewerEngine.ts');
    expect(engine.match(/castShadow = true/g)).toHaveLength(2); // the key light and each mesh
    expect(engine).toMatch(/key\.castShadow = true/);
    expect(engine).not.toMatch(/rim\.castShadow/);
    expect(LOOK.shadow.mapSize).toBe(1024);
    const coverage = engine.slice(engine.indexOf('private coverage('), engine.indexOf('private viewportSize('));
    expect(coverage).toMatch(/renderer\.shadowMap\.autoUpdate = false;/);
    expect(coverage).toMatch(/finally \{[\s\S]*renderer\.shadowMap\.autoUpdate = shadowAutoUpdate;/);
    const dispose = engine.slice(engine.indexOf('dispose(): void'), engine.indexOf('// ─── Set-up ───'));
    expect(dispose).toMatch(/this\.keyLight\?\.dispose\(\)/);
  });
});
