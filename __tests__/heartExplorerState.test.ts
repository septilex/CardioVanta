/**
 * The explorer's view state (B4 Inspect mode): which transitions are allowed, and that stepping back never loses the
 * selection the student was looking at.
 */
import {
  INITIAL_EXPLORER_STATE,
  INSPECTABLE_IDS,
  canInspect,
  explorerMode,
  explorerReducer,
  type ExplorerAction,
  type ExplorerState,
} from '../src/lib/explorer/explorerState';
import { HEART_MANIFEST } from '../src/lib/explorer/manifest';

const run = (...actions: ExplorerAction[]) => actions.reduce(explorerReducer, INITIAL_EXPLORER_STATE);
const LV = 'left-ventricle';

describe('explorer state', () => {
  it('starts in the overview with nothing selected or inspected', () => {
    expect(INITIAL_EXPLORER_STATE).toEqual({ selectedId: null, inspectedId: null, sectionMm: null });
    expect(explorerMode(INITIAL_EXPLORER_STATE)).toBe('overview');
  });

  it('offers Inspect for the left ventricle only in this release, and only for a mapped structure', () => {
    expect([...INSPECTABLE_IDS]).toEqual([LV]);
    expect(HEART_MANIFEST.structures.some((s) => s.id === LV)).toBe(true);
    expect(canInspect(LV)).toBe(true);
    for (const s of HEART_MANIFEST.structures.filter((s) => s.id !== LV)) expect(canInspect(s.id)).toBe(false);
    expect(canInspect(null)).toBe(false);
    expect(canInspect(undefined)).toBe(false);
  });

  it('selects and clears', () => {
    const selected = run({ type: 'select', id: 'right-atrium' });
    expect(selected).toEqual({ selectedId: 'right-atrium', inspectedId: null, sectionMm: null });
    expect(explorerMode(selected)).toBe('selected');
    expect(explorerReducer(selected, { type: 'select', id: null })).toEqual(INITIAL_EXPLORER_STATE);
  });

  it('inspects the selected left ventricle, keeping it selected', () => {
    const s = run({ type: 'select', id: LV }, { type: 'inspect' });
    expect(s).toEqual({ selectedId: LV, inspectedId: LV, sectionMm: null });
    expect(explorerMode(s)).toBe('inspecting');
  });

  it('can inspect the left ventricle directly (double-click in the model), selecting it as well', () => {
    expect(run({ type: 'inspect', id: LV })).toEqual({ selectedId: LV, inspectedId: LV, sectionMm: null });
    expect(run({ type: 'select', id: 'aortic-arch' }, { type: 'inspect', id: LV })).toEqual({
      selectedId: LV,
      inspectedId: LV,
      sectionMm: null,
    });
  });

  it('ignores Inspect for anything that cannot be inspected, and with nothing selected', () => {
    const ra = run({ type: 'select', id: 'right-atrium' });
    expect(explorerReducer(ra, { type: 'inspect' })).toBe(ra);
    expect(explorerReducer(ra, { type: 'inspect', id: 'right-atrium' })).toBe(ra);
    expect(explorerReducer(INITIAL_EXPLORER_STATE, { type: 'inspect' })).toBe(INITIAL_EXPLORER_STATE);
    expect(explorerReducer(INITIAL_EXPLORER_STATE, { type: 'inspect', id: 'not-a-structure' })).toBe(
      INITIAL_EXPLORER_STATE
    );
  });

  it('steps back one level at a time: inspecting -> selected (selection kept) -> overview', () => {
    const inspecting = run({ type: 'select', id: LV }, { type: 'inspect' });
    const back1 = explorerReducer(inspecting, { type: 'back' });
    expect(back1).toEqual({ selectedId: LV, inspectedId: null, sectionMm: null });
    expect(explorerMode(back1)).toBe('selected');
    const back2 = explorerReducer(back1, { type: 'back' });
    expect(back2).toEqual(INITIAL_EXPLORER_STATE);
    expect(explorerReducer(back2, { type: 'back' })).toBe(back2);
  });

  it('"Back to whole heart" leaves the inspection and keeps the selection; it does nothing otherwise', () => {
    const inspecting = run({ type: 'inspect', id: LV });
    expect(explorerReducer(inspecting, { type: 'exitInspect' })).toEqual({ selectedId: LV, inspectedId: null, sectionMm: null });
    const selected = run({ type: 'select', id: LV });
    expect(explorerReducer(selected, { type: 'exitInspect' })).toBe(selected);
  });

  it('ends the inspection when another structure is selected or the selection is cleared', () => {
    const inspecting = run({ type: 'inspect', id: LV });
    expect(explorerReducer(inspecting, { type: 'select', id: 'right-ventricle' })).toEqual({
      selectedId: 'right-ventricle',
      inspectedId: null,
      sectionMm: null,
    });
    expect(explorerReducer(inspecting, { type: 'select', id: null })).toEqual(INITIAL_EXPLORER_STATE);
  });

  it('keeps the inspection when the inspected structure is selected again (a click on it in the model)', () => {
    const inspecting = run({ type: 'inspect', id: LV });
    expect(explorerReducer(inspecting, { type: 'select', id: LV })).toBe(inspecting);
    expect(explorerReducer(inspecting, { type: 'inspect' })).toBe(inspecting);
  });

  it('never holds an inspected structure that is not also the selected one', () => {
    const actions: ExplorerAction[] = [
      { type: 'select', id: LV },
      { type: 'inspect' },
      { type: 'select', id: 'right-atrium' },
      { type: 'inspect', id: LV },
      { type: 'back' },
      { type: 'inspect' },
      { type: 'exitInspect' },
      { type: 'back' },
      { type: 'inspect', id: LV },
      { type: 'select', id: null },
    ];
    let state: ExplorerState = INITIAL_EXPLORER_STATE;
    for (const action of actions) {
      state = explorerReducer(state, action);
      if (state.inspectedId !== null) expect(state.selectedId).toBe(state.inspectedId);
    }
  });
});
