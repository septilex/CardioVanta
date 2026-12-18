/**
 * B5: the section's place in the explorer state (explorerState.ts) and the position helpers (lvSection.ts).
 */
import {
  INITIAL_EXPLORER_STATE,
  SECTIONABLE_IDS,
  canSection,
  explorerMode,
  explorerReducer,
  type ExplorerAction,
  type ExplorerState,
} from '../src/lib/explorer/explorerState';
import {
  LV_SECTION,
  clampSectionMm,
  describeSectionPosition,
  describeSectionShape,
  longAxisToApex,
  sectionRegion,
} from '../src/lib/explorer/lvSection';

const LV = 'left-ventricle';
const run = (...actions: ExplorerAction[]) => actions.reduce(explorerReducer, INITIAL_EXPLORER_STATE);
const inspecting = () => run({ type: 'inspect', id: LV });
const sectioning = () => run({ type: 'inspect', id: LV }, { type: 'section', on: true });

describe('explorer state: section (B5)', () => {
  it('offers a section for the left ventricle only', () => {
    expect([...SECTIONABLE_IDS]).toEqual([LV]);
    expect(canSection(LV)).toBe(true);
    expect(canSection('right-ventricle')).toBe(false);
    expect(canSection(null)).toBe(false);
  });

  it('shows a section only while the left ventricle is inspected, starting mid-way along the long axis', () => {
    const s = sectioning();
    expect(s).toEqual({ selectedId: LV, inspectedId: LV, sectionMm: LV_SECTION.defaultMm });
    expect(explorerMode(s)).toBe('sectioning');
    // Not from the overview, not from a plain selection.
    expect(explorerReducer(INITIAL_EXPLORER_STATE, { type: 'section', on: true })).toBe(INITIAL_EXPLORER_STATE);
    const selected = run({ type: 'select', id: LV });
    expect(explorerReducer(selected, { type: 'section', on: true })).toBe(selected);
    // Showing it again keeps the plane where it is.
    const moved = explorerReducer(s, { type: 'moveSection', mm: 70 });
    expect(explorerReducer(moved, { type: 'section', on: true })).toBe(moved);
  });

  it('moves the plane within the allowed range, in whole millimetres, and ignores moves without a section', () => {
    let s = sectioning();
    s = explorerReducer(s, { type: 'moveSection', mm: 70.4 });
    expect(s.sectionMm).toBe(70);
    s = explorerReducer(s, { type: 'moveSection', mm: -10 });
    expect(s.sectionMm).toBe(LV_SECTION.minMm);
    s = explorerReducer(s, { type: 'moveSection', mm: 500 });
    expect(s.sectionMm).toBe(LV_SECTION.maxMm);
    expect(explorerReducer(s, { type: 'moveSection', mm: LV_SECTION.maxMm })).toBe(s);
    const plain = inspecting();
    expect(explorerReducer(plain, { type: 'moveSection', mm: 30 })).toBe(plain);
  });

  it('resets the plane to the middle of the long axis', () => {
    const moved = explorerReducer(sectioning(), { type: 'moveSection', mm: 12 });
    expect(explorerReducer(moved, { type: 'resetSection' }).sectionMm).toBe(LV_SECTION.defaultMm);
    const s = sectioning();
    expect(explorerReducer(s, { type: 'resetSection' })).toBe(s);
    expect(explorerReducer(inspecting(), { type: 'resetSection' }).sectionMm).toBeNull();
  });

  it('removes the section and keeps inspecting', () => {
    const s = explorerReducer(sectioning(), { type: 'section', on: false });
    expect(s).toEqual({ selectedId: LV, inspectedId: LV, sectionMm: null });
    expect(explorerMode(s)).toBe('inspecting');
    expect(explorerReducer(s, { type: 'section', on: false })).toBe(s);
  });

  it('steps back one level at a time: sectioning -> inspecting -> selected -> overview', () => {
    const modes: string[] = [];
    let s: ExplorerState = explorerReducer(sectioning(), { type: 'moveSection', mm: 80 });
    modes.push(explorerMode(s));
    for (let i = 0; i < 3; i++) {
      s = explorerReducer(s, { type: 'back' });
      modes.push(explorerMode(s));
    }
    expect(modes).toEqual(['sectioning', 'inspecting', 'selected', 'overview']);
  });

  it('ends the section with the inspection: Back to whole heart, another structure, or clearing the selection', () => {
    expect(explorerReducer(sectioning(), { type: 'exitInspect' })).toEqual({ selectedId: LV, inspectedId: null, sectionMm: null });
    expect(explorerReducer(sectioning(), { type: 'select', id: 'right-ventricle' })).toEqual({
      selectedId: 'right-ventricle',
      inspectedId: null,
      sectionMm: null,
    });
    expect(explorerReducer(sectioning(), { type: 'select', id: null })).toEqual(INITIAL_EXPLORER_STATE);
    // Clicking the left ventricle itself in the model changes nothing.
    const s = sectioning();
    expect(explorerReducer(s, { type: 'select', id: LV })).toBe(s);
  });

  it('never has a section without an inspection of a sectionable structure, whatever the order of actions', () => {
    const actions: ExplorerAction[] = [
      { type: 'section', on: true },
      { type: 'select', id: LV },
      { type: 'section', on: true },
      { type: 'inspect' },
      { type: 'section', on: true },
      { type: 'moveSection', mm: 3 },
      { type: 'back' },
      { type: 'moveSection', mm: 50 },
      { type: 'section', on: true },
      { type: 'select', id: 'aortic-arch' },
      { type: 'section', on: true },
      { type: 'inspect', id: LV },
      { type: 'section', on: true },
      { type: 'exitInspect' },
      { type: 'resetSection' },
    ];
    let state: ExplorerState = INITIAL_EXPLORER_STATE;
    for (const action of actions) {
      state = explorerReducer(state, action);
      if (state.sectionMm !== null) {
        expect(canSection(state.inspectedId)).toBe(true);
        expect(state.selectedId).toBe(state.inspectedId);
        expect(state.sectionMm).toBeGreaterThanOrEqual(LV_SECTION.minMm);
        expect(state.sectionMm).toBeLessThanOrEqual(LV_SECTION.maxMm);
      }
    }
  });
});

describe('section position (lvSection.ts)', () => {
  it('has a unit long axis that points from the base toward the apex', () => {
    const [x, y, z] = longAxisToApex();
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 12);
    const apex = LV_SECTION.apexM;
    const base = LV_SECTION.baseCentreM;
    const along = (apex[0] - base[0]) * x + (apex[1] - base[1]) * y + (apex[2] - base[2]) * z;
    expect(along * 1000).toBeCloseTo(LV_SECTION.longAxisMm, 1);
  });

  it('keeps the slider inside the ventricle and starts it in the middle third', () => {
    expect(LV_SECTION.minMm).toBeGreaterThan(0);
    expect(LV_SECTION.maxMm).toBeLessThan(LV_SECTION.extentMm);
    expect(sectionRegion(LV_SECTION.defaultMm)).toBe('mid');
    expect(clampSectionMm(Number.NaN)).toBe(LV_SECTION.defaultMm);
  });

  it('names the region by thirds of the long axis, and the level of the basal opening beyond it', () => {
    const third = LV_SECTION.longAxisMm / 3;
    expect(sectionRegion(2)).toBe('apical');
    expect(sectionRegion(third)).toBe('apical');
    expect(sectionRegion(third + 0.1)).toBe('mid');
    expect(sectionRegion(2 * third + 0.1)).toBe('basal');
    expect(sectionRegion(LV_SECTION.longAxisMm + 0.1)).toBe('opening');
    expect(describeSectionPosition(45)).toBe('Mid-ventricular third, 45 mm from the apex');
    expect(describeSectionPosition(8)).toBe('Apical third, 8 mm from the apex');
    expect(describeSectionPosition(75)).toBe('Basal third, 75 mm from the apex');
    expect(describeSectionPosition(95)).toBe('Level of the basal opening, 95 mm from the apex');
  });

  it('describes the measured cut without claiming tissue layers', () => {
    const base = { wallAreaMm2: 1, holeAreaMm2: 0 };
    const texts = [
      describeSectionShape({ ...base, mm: 45, solids: 1, holes: 1 }),
      describeSectionShape({ ...base, mm: 8, solids: 1, holes: 0 }),
      describeSectionShape({ ...base, mm: 93, solids: 2, holes: 0 }),
      describeSectionShape({ ...base, mm: 99, solids: 0, holes: 0 }),
    ];
    expect(texts).toEqual([
      'The cut goes through the wall all the way round the cavity.',
      'Solid wall: in this model the cavity has not begun this close to the apex.',
      'The cut meets the basal opening, so the wall is open here.',
      'The plane does not cut the left ventricle here.',
    ]);
    for (const text of texts) expect(text).not.toMatch(/myocard|endocard|epicard/i);
  });
});
