/**
 * The 3D Heart Explorer works without the canvas: the structure list selects and clears, the details and the live
 * region follow, and selections made in the 3D view flow back. The viewport mounts the engine, places the label,
 * offers camera buttons, and recovers from a failed load. WebGL itself is exercised in the browser check
 * (scripts/verify_heart_explorer.cjs), not in jsdom.
 */
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { HeartExplorer } from '../src/app/explorer/HeartExplorer';
import type { HeartViewportProps } from '../src/app/explorer/HeartViewport';
import HeartViewport from '../src/app/explorer/HeartViewport';
import { structureColour } from '../src/lib/explorer/engine/palette';
import { HEART_MANIFEST } from '../src/lib/explorer/manifest';
import { LV_SECTION } from '../src/lib/explorer/lvSection';
import type { HeartViewer, ViewerOptions } from '../src/lib/explorer/types';

jest.mock('../src/lib/explorer/engine/HeartViewerEngine', () => ({
  createHeartViewer: () => {
    throw new Error('the real engine must not run in jsdom');
  },
}));

let viewportProps: HeartViewportProps | null = null;
function FakeViewport(props: HeartViewportProps) {
  React.useEffect(() => {
    viewportProps = props;
  });
  return (
    <div
      data-testid="viewport"
      data-selected={props.selectedId ?? ''}
      data-inspected={props.inspectedId ?? ''}
      data-section={props.sectionMm ?? ''}
    />
  );
}

const structures = HEART_MANIFEST.structures;
const list = () => screen.getByRole('navigation', { name: 'Heart structures' });
const item = (name: string) => within(list()).getByRole('button', { name });
const live = () => screen.getByRole('status');

describe('HeartExplorer', () => {
  beforeEach(() => {
    viewportProps = null;
  });

  it('lists every mapped structure once, grouped by category', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    expect(within(list()).getAllByRole('button')).toHaveLength(structures.length);
    expect(within(list()).getAllByRole('heading').map((h) => h.textContent)).toEqual([
      'Chambers',
      'Great vessels',
      'Coronary arteries',
      'Cardiac veins',
    ]);
    for (const s of structures) expect(item(s.name)).toHaveAttribute('aria-pressed', 'false');
  });

  it('selects from the list, shows the details, announces it and tells the viewport', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    fireEvent.click(item('Left ventricle'));
    expect(item('Left ventricle')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { level: 2, name: 'Left ventricle' })).toBeInTheDocument();
    expect(screen.getByText('VH_M_heart_left_ventricle')).toBeInTheDocument();
    expect(live()).toHaveTextContent('Selected: Left ventricle');
    expect(screen.getByTestId('viewport')).toHaveAttribute('data-selected', 'left-ventricle');
  });

  it('changes the selection and clears it from the list, the button and the 3D view', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    fireEvent.click(item('Right atrium'));
    fireEvent.click(item('Pulmonary trunk'));
    expect(item('Right atrium')).toHaveAttribute('aria-pressed', 'false');
    expect(item('Pulmonary trunk')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(item('Pulmonary trunk'));
    expect(screen.getByRole('heading', { level: 2, name: 'No structure selected' })).toBeInTheDocument();
    expect(live()).toHaveTextContent('Selection cleared');

    fireEvent.click(item('Coronary sinus'));
    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(screen.getByTestId('viewport')).toHaveAttribute('data-selected', '');

    act(() => viewportProps!.onSelect('right-coronary-artery'));
    expect(item('Right coronary artery')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/ends within 0\.2 mm of the aortic root/)).toBeInTheDocument();
    act(() => viewportProps!.onSelect(null));
    expect(item('Right coronary artery')).toHaveAttribute('aria-pressed', 'false');
  });

  it('keeps the list usable when the 3D view is unavailable', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    act(() => viewportProps!.onStateChange!('unsupported'));
    expect(screen.getByText(/3D view is not available/)).toBeInTheDocument();
    fireEvent.click(item('Arch of aorta'));
    expect(screen.getByRole('heading', { level: 2, name: 'Arch of aorta' })).toBeInTheDocument();
  });

  it('credits the source under CC BY 4.0, states the limits and lists what is left out', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    const credit = screen.getByRole('contentinfo');
    expect(credit).toHaveTextContent('CC BY 4.0');
    expect(credit).toHaveTextContent('Kristen Browne and Heidi Schlehlein');
    expect(credit).toHaveTextContent('not a diagnosis');
    expect(credit).toHaveTextContent('have not been reviewed by an anatomy expert');
    expect(within(credit).getByRole('link', { name: 'CC BY 4.0' })).toHaveAttribute(
      'href',
      'https://creativecommons.org/licenses/by/4.0/'
    );
    expect(credit).toHaveTextContent('Circumflex artery.');
    expect(credit).toHaveTextContent('The Human Reference Atlas does not endorse CardioVanta.');
  });

  it("colours every list dot with the structure's model colour from the shared palette", () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    const hex = (h: string) => {
      const n = parseInt(h.slice(1), 16);
      return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`;
    };
    for (const s of structures) {
      const dot = item(s.name).querySelector('.hx-swatch') as HTMLElement;
      expect(dot).toHaveAttribute('aria-hidden', 'true');
      // structureColour() is what HeartViewerEngine builds the structure's material from.
      expect(dot.style.background).toBe(hex(structureColour(s)));
      expect(dot).toHaveAttribute('data-colour', structureColour(s));
    }
    // The five great vessels that carry deoxygenated blood show blue in the list, as they do in the model.
    for (const name of ['Pulmonary trunk', 'Right pulmonary artery', 'Left pulmonary artery', 'Superior vena cava', 'Inferior vena cava']) {
      expect((item(name).querySelector('.hx-swatch') as HTMLElement).style.background).toBe('rgb(92, 111, 158)');
    }
  });

  it('lists 32 structures with the aortic root among the great vessels', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    expect(within(list()).getAllByRole('button')).toHaveLength(32);
    const great = screen.getByRole('heading', { level: 3, name: 'Great vessels' }).closest('section')!;
    expect(within(great).getByRole('button', { name: 'Aortic root' })).toHaveAttribute('data-structure-id', 'aortic-root');
  });

  it('selects the aortic root from the list and shows its source and limits', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    fireEvent.click(item('Aortic root'));
    expect(item('Aortic root')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { level: 2, name: 'Aortic root' })).toBeInTheDocument();
    expect(screen.getByText('Great vessel')).toBeInTheDocument();
    expect(screen.getByText('VH_M_aortic_valve')).toBeInTheDocument();
    const details = screen.getByRole('heading', { level: 2, name: 'Aortic root' }).closest('section')!;
    expect(details).toHaveTextContent('“aortic valve” (UBERON:0002137), shown here as “Aortic root”.');
    expect(details).toHaveTextContent('Individual valve cusps and sinuses are not separately resolved');
    expect(details).toHaveTextContent('has not been confirmed');
    expect(details).toHaveTextContent('Not reviewed by a qualified anatomist');
    expect(live()).toHaveTextContent('Selected: Aortic root');
    expect(screen.getByTestId('viewport')).toHaveAttribute('data-selected', 'aortic-root');
  });

  it('follows an aortic-root selection made in the 3D view', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    act(() => viewportProps!.onSelect('aortic-root'));
    expect(item('Aortic root')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { level: 2, name: 'Aortic root' })).toBeInTheDocument();
    act(() => viewportProps!.onSelect(null));
    expect(item('Aortic root')).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows the corrected LAD name and keeps the source label traceable', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    fireEvent.click(item('Left anterior descending artery'));
    const details = screen.getByRole('heading', { level: 2, name: 'Left anterior descending artery' }).closest('section')!;
    expect(details).toHaveTextContent('VH_M_left_anterior_descending_artery');
    expect(details).toHaveTextContent(
      '“Anterior descending branch of left pulmonary artery” (FMA:8636), shown here as “Left anterior descending artery”.'
    );
    // Structures whose display name matches the source carry no correction line.
    fireEvent.click(item('Left ventricle'));
    expect(screen.getByRole('heading', { level: 2, name: 'Left ventricle' }).closest('section')!).not.toHaveTextContent(
      'shown here as'
    );
  });

  it('discloses the missing circumflex, epicardial fat, post-mortem geometry and illustrative colours', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    const credit = screen.getByRole('contentinfo');
    const circumflex =
      'The circumflex artery is not represented in this male reference model. No replacement geometry has been added.';
    expect(within(credit).getByText('Circumflex artery.').closest('li')).toHaveTextContent(circumflex);
    expect(within(credit).getByText('Epicardial fat.').closest('li')).toHaveTextContent(
      'Epicardial fat is not represented in the source model'
    );
    expect(within(credit).getByText('Post-mortem reference geometry.').closest('li')).toHaveTextContent(
      'Its cardiac phase and preservation state are unknown'
    );
    const colours = 'Colours are illustrative educational conventions, not the natural tissue colours of a living heart.';
    expect(within(credit).getByText('Illustrative colours.').closest('li')).toHaveTextContent(colours);
    // The colour statement is also shown outside the collapsed limitations list: next to the colour dots it explains.
    const note = within(list()).getByText(colours);
    expect(note.tagName).toBe('P');
    expect(note.closest('details')).toBeNull();
    expect(within(credit).getByText(/Model limitations/)).toBeInTheDocument();
    // The coronary entries point at the same limit without implying the donor lacked the artery.
    fireEvent.click(item('Left coronary artery (main stem)'));
    const lca = screen.getByRole('heading', { level: 2, name: 'Left coronary artery (main stem)' }).closest('section')!;
    expect(lca).toHaveTextContent('the circumflex artery is not represented in this male reference model');
    fireEvent.click(item('Posterior descending artery'));
    const pda = screen.getByRole('heading', { level: 2, name: 'Posterior descending artery' }).closest('section')!;
    expect(pda).toHaveTextContent('does not show a complete coronary dominance pattern');
    expect(credit).not.toHaveTextContent(/donor (had|lacked) no circumflex/i);
  });
});

describe('HeartExplorer Inspect mode (B4)', () => {
  const viewport = () => screen.getByTestId('viewport');
  const details = () => screen.getByRole('heading', { level: 2 }).closest('section')!;

  beforeEach(() => {
    viewportProps = null;
  });

  it('offers Inspect for the selected left ventricle only', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    expect(screen.queryByRole('button', { name: 'Inspect' })).toBeNull();
    for (const s of structures.filter((s) => s.id !== 'left-ventricle')) {
      fireEvent.click(item(s.name));
      expect(within(details()).queryByRole('button', { name: 'Inspect' })).toBeNull();
    }
    fireEvent.click(item('Left ventricle'));
    expect(within(details()).getByRole('button', { name: 'Inspect' })).toBeInTheDocument();
  });

  it('inspects the left ventricle, tells the viewport, announces it and explains what is shown', () => {
    const { container } = render(<HeartExplorer Viewport={FakeViewport} />);
    fireEvent.click(item('Left ventricle'));
    fireEvent.click(screen.getByRole('button', { name: 'Inspect' }));
    expect(viewport()).toHaveAttribute('data-inspected', 'left-ventricle');
    expect(viewport()).toHaveAttribute('data-selected', 'left-ventricle');
    expect(container.querySelector('.hx')).toHaveAttribute('data-mode', 'inspecting');
    expect(details()).toHaveTextContent('Inspecting · Chamber');
    expect(details()).toHaveTextContent('exactly where it sits in the donor heart');
    expect(live()).toHaveTextContent('Inspecting Left ventricle in place');
    expect(live()).toHaveTextContent('Press Escape to return to the whole heart');
    expect(viewportProps!.inspectedGroupLabel).toBe('Chambers');
    expect(item('Left ventricle')).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps focus on the same button, which becomes "Back to whole heart" and returns, keeping the selection', () => {
    const { container } = render(<HeartExplorer Viewport={FakeViewport} />);
    fireEvent.click(item('Left ventricle'));
    const button = screen.getByRole('button', { name: 'Inspect' });
    button.focus();
    fireEvent.click(button);
    const back = screen.getByRole('button', { name: 'Back to whole heart' });
    expect(back).toBe(button);
    expect(document.activeElement).toBe(back);
    expect(back).toHaveAttribute('aria-keyshortcuts', 'Escape');
    fireEvent.click(back);
    expect(viewport()).toHaveAttribute('data-inspected', '');
    expect(viewport()).toHaveAttribute('data-selected', 'left-ventricle');
    expect(container.querySelector('.hx')).toHaveAttribute('data-mode', 'selected');
    expect(live()).toHaveTextContent('Returned to the whole heart. Left ventricle is still selected.');
    expect(screen.getByRole('button', { name: 'Inspect' })).toBe(button);
  });

  it('steps back with Escape anywhere on the page, and Escape does nothing extra afterwards', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    fireEvent.click(item('Left ventricle'));
    fireEvent.click(screen.getByRole('button', { name: 'Inspect' }));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(viewport()).toHaveAttribute('data-inspected', '');
    expect(viewport()).toHaveAttribute('data-selected', 'left-ventricle');
    // Outside Inspect the page-level handler is gone (the canvas owns Escape for clearing a selection).
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(viewport()).toHaveAttribute('data-selected', 'left-ventricle');
  });

  it('does not step back when Escape was already handled, or with a modifier', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    fireEvent.click(item('Left ventricle'));
    fireEvent.click(screen.getByRole('button', { name: 'Inspect' }));
    const handled = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    handled.preventDefault();
    act(() => {
      document.body.dispatchEvent(handled);
    });
    fireEvent.keyDown(document.body, { key: 'Escape', ctrlKey: true });
    expect(viewport()).toHaveAttribute('data-inspected', 'left-ventricle');
  });

  it('returns through the viewport breadcrumb ("Heart")', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    fireEvent.click(item('Left ventricle'));
    fireEvent.click(screen.getByRole('button', { name: 'Inspect' }));
    act(() => viewportProps!.onExitInspect!());
    expect(viewport()).toHaveAttribute('data-inspected', '');
    expect(viewport()).toHaveAttribute('data-selected', 'left-ventricle');
  });

  it('accepts Inspect requests from the 3D view (Enter, double-click) for the left ventricle only', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    act(() => viewportProps!.onInspect!('right-atrium'));
    expect(viewport()).toHaveAttribute('data-inspected', '');
    act(() => viewportProps!.onInspect!('left-ventricle'));
    expect(viewport()).toHaveAttribute('data-inspected', 'left-ventricle');
    expect(viewport()).toHaveAttribute('data-selected', 'left-ventricle');
    expect(item('Left ventricle')).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps the inspection when the inspected structure is clicked again in the model', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    act(() => viewportProps!.onInspect!('left-ventricle'));
    act(() => viewportProps!.onSelect('left-ventricle'));
    expect(viewport()).toHaveAttribute('data-inspected', 'left-ventricle');
    expect(live()).toHaveTextContent('Inspecting Left ventricle in place');
  });

  it('ends the inspection when another structure is chosen from the list', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    act(() => viewportProps!.onInspect!('left-ventricle'));
    fireEvent.click(item('Right ventricle'));
    expect(viewport()).toHaveAttribute('data-inspected', '');
    expect(viewport()).toHaveAttribute('data-selected', 'right-ventricle');
    expect(within(details()).queryByRole('button', { name: /Inspect|Back to whole heart/ })).toBeNull();
  });

  it('ends the inspection when the selection is cleared', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    act(() => viewportProps!.onInspect!('left-ventricle'));
    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(viewport()).toHaveAttribute('data-inspected', '');
    expect(viewport()).toHaveAttribute('data-selected', '');
  });

  it('states in the credit that Inspect and Section change no geometry and add nothing', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    const credit = screen.getByRole('contentinfo');
    expect(credit).toHaveTextContent('Inspect shows the left ventricle in its original position');
    expect(credit).toHaveTextContent('the geometry itself is not changed, and nothing is added to or reshaped in it');
  });
});

describe('HeartExplorer Section mode (B5)', () => {
  const viewport = () => screen.getByTestId('viewport');
  const details = () => screen.getByRole('heading', { level: 2 }).closest('section')!;
  const inspectLv = () => {
    fireEvent.click(item('Left ventricle'));
    fireEvent.click(screen.getByRole('button', { name: 'Inspect' }));
  };

  beforeEach(() => {
    viewportProps = null;
  });

  it('offers Section only while the left ventricle is inspected', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    fireEvent.click(item('Left ventricle'));
    expect(screen.queryByRole('button', { name: 'Section' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Inspect' }));
    expect(screen.getByRole('button', { name: 'Section' })).toBeInTheDocument();
    fireEvent.click(item('Right ventricle'));
    expect(screen.queryByRole('button', { name: 'Section' })).toBeNull();
  });

  it('shows the section mid-way along the long axis, tells the viewport, announces it and explains the cut face', () => {
    const { container } = render(<HeartExplorer Viewport={FakeViewport} />);
    inspectLv();
    fireEvent.click(screen.getByRole('button', { name: 'Section' }));
    expect(viewport()).toHaveAttribute('data-section', String(LV_SECTION.defaultMm));
    expect(viewport()).toHaveAttribute('data-inspected', 'left-ventricle');
    expect(container.querySelector('.hx')).toHaveAttribute('data-mode', 'sectioning');
    expect(details()).toHaveTextContent('Section · Chamber');
    expect(details()).toHaveTextContent('mid-ventricular third, 45 mm from the apex');
    expect(details()).toHaveTextContent('computed from the donor surface and drawn in one flat colour');
    expect(details()).toHaveTextContent('does not show separate tissue layers');
    expect(live()).toHaveTextContent('Section shown: Left ventricle cut across its long axis');
    expect(live()).toHaveTextContent('Press Escape to remove the section');
  });

  it('keeps focus on the Section button, which becomes "Remove section" and back', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    inspectLv();
    const button = screen.getByRole('button', { name: 'Section' });
    button.focus();
    fireEvent.click(button);
    const remove = screen.getByRole('button', { name: 'Remove section' });
    expect(remove).toBe(button);
    expect(document.activeElement).toBe(remove);
    expect(remove).toHaveAttribute('aria-keyshortcuts', 'Escape');
    fireEvent.click(remove);
    expect(viewport()).toHaveAttribute('data-section', '');
    expect(viewport()).toHaveAttribute('data-inspected', 'left-ventricle');
    expect(live()).toHaveTextContent('Section removed. Still inspecting Left ventricle.');
  });

  it('moves and resets the plane through the viewport', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    inspectLv();
    fireEvent.click(screen.getByRole('button', { name: 'Section' }));
    act(() => viewportProps!.onSectionMove!(80.4));
    expect(viewport()).toHaveAttribute('data-section', '80');
    expect(details()).toHaveTextContent('basal third, 80 mm from the apex');
    act(() => viewportProps!.onSectionReset!());
    expect(viewport()).toHaveAttribute('data-section', String(LV_SECTION.defaultMm));
    expect(live()).toHaveTextContent('Section plane back at Mid-ventricular third, 45 mm from the apex.');
  });

  it('steps back one level per Escape: section, then Inspect, then nothing more from the page', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    inspectLv();
    fireEvent.click(screen.getByRole('button', { name: 'Section' }));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(viewport()).toHaveAttribute('data-section', '');
    expect(viewport()).toHaveAttribute('data-inspected', 'left-ventricle');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(viewport()).toHaveAttribute('data-inspected', '');
    expect(viewport()).toHaveAttribute('data-selected', 'left-ventricle');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(viewport()).toHaveAttribute('data-selected', 'left-ventricle');
  });

  it('removes the section through the breadcrumb, and leaves everything through "Back to whole heart"', () => {
    const { container } = render(<HeartExplorer Viewport={FakeViewport} />);
    inspectLv();
    fireEvent.click(screen.getByRole('button', { name: 'Section' }));
    act(() => viewportProps!.onExitSection!());
    expect(viewport()).toHaveAttribute('data-section', '');
    fireEvent.click(screen.getByRole('button', { name: 'Section' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back to whole heart' }));
    expect(viewport()).toHaveAttribute('data-section', '');
    expect(viewport()).toHaveAttribute('data-inspected', '');
    expect(viewport()).toHaveAttribute('data-selected', 'left-ventricle');
    expect(container.querySelector('.hx')).toHaveAttribute('data-mode', 'selected');
  });

  it('ends the section with the inspection when another structure is chosen or the selection is cleared', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    inspectLv();
    fireEvent.click(screen.getByRole('button', { name: 'Section' }));
    fireEvent.click(item('Right ventricle'));
    expect(viewport()).toHaveAttribute('data-section', '');
    expect(viewport()).toHaveAttribute('data-inspected', '');
    inspectLv();
    fireEvent.click(screen.getByRole('button', { name: 'Section' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(viewport()).toHaveAttribute('data-section', '');
    expect(viewport()).toHaveAttribute('data-selected', '');
  });

  it('keeps the section when the left ventricle is clicked or double-clicked in the model', () => {
    render(<HeartExplorer Viewport={FakeViewport} />);
    inspectLv();
    fireEvent.click(screen.getByRole('button', { name: 'Section' }));
    act(() => viewportProps!.onSelect('left-ventricle'));
    act(() => viewportProps!.onInspect!('left-ventricle'));
    expect(viewport()).toHaveAttribute('data-section', String(LV_SECTION.defaultMm));
  });
});

describe('HeartViewport', () => {
  type FakeViewer = HeartViewer & { options: ViewerOptions; [k: string]: unknown };
  let viewers: FakeViewer[];
  const factory = (container: HTMLElement, options: ViewerOptions): HeartViewer => {
    const viewer = {
      options,
      container,
      select: jest.fn(),
      inspect: jest.fn(),
      section: jest.fn(),
      resetView: jest.fn(),
      zoom: jest.fn(),
      setReducedMotion: jest.fn(),
      dispose: jest.fn(),
    } as unknown as FakeViewer;
    viewers.push(viewer);
    return viewer;
  };
  const renderViewport = (overrides: Partial<HeartViewportProps> = {}) => {
    const props: HeartViewportProps = {
      modelUrl: HEART_MANIFEST.asset.url,
      structures,
      selectedId: null,
      onSelect: jest.fn(),
      reducedMotion: false,
      createViewer: factory,
      ...overrides,
    };
    const result = render(<HeartViewport {...props} />);
    return { ...result, props };
  };

  beforeEach(() => {
    viewers = [];
  });

  it('mounts one engine, passes selection and motion preference, and disposes it on unmount', () => {
    const { rerender, unmount, props } = renderViewport({ reducedMotion: true });
    expect(viewers).toHaveLength(1);
    expect(viewers[0].options.modelUrl).toBe(HEART_MANIFEST.asset.url);
    expect(viewers[0].options.reducedMotion).toBe(true);
    rerender(<HeartViewport {...props} selectedId="left-atrium" reducedMotion={false} />);
    expect(viewers[0].select).toHaveBeenLastCalledWith('left-atrium');
    expect(viewers[0].setReducedMotion).toHaveBeenLastCalledWith(false);
    expect(viewers).toHaveLength(1);
    unmount();
    expect(viewers[0].dispose).toHaveBeenCalledTimes(1);
  });

  it('shows camera buttons once ready and sends them to the engine', () => {
    renderViewport();
    expect(screen.queryByRole('button', { name: 'Reset view' })).toBeNull();
    act(() => viewers[0].options.callbacks.onState('ready'));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset view' }));
    expect(viewers[0].zoom).toHaveBeenNthCalledWith(1, 1);
    expect(viewers[0].zoom).toHaveBeenNthCalledWith(2, -1);
    expect(viewers[0].resetView).toHaveBeenCalledTimes(1);
  });

  it('places the label at the anchor with a leader line and hides it when the selection clears', () => {
    const { rerender, props } = renderViewport();
    rerender(<HeartViewport {...props} selectedId="left-ventricle" />);
    const label = screen.getByTestId('hx-label');
    expect(label).toHaveTextContent('Left ventricle');
    const anchor = { x: 200, y: 150, centreX: 100, centreY: 150, marginPx: 3, settled: true };
    act(() => viewers[0].options.callbacks.onAnchor({ ...anchor, state: 'visible' }));
    expect(label).toBeVisible();
    expect(label).toHaveAttribute('data-anchor-x', '200');
    expect(label).toHaveAttribute('data-anchor-state', 'visible');
    expect(label).toHaveAttribute('data-anchor-margin', '3');
    expect(label).toHaveAttribute('data-anchor-settled', 'true');
    const line = document.querySelector<SVGLineElement>('.hx-leader line')!;
    expect(line.getAttribute('x1')).toBe('200.0');
    expect(label).not.toHaveClass('is-occluded');
    act(() => viewers[0].options.callbacks.onAnchor({ ...anchor, state: 'occluded', marginPx: 0 }));
    expect(label).toHaveClass('is-occluded');
    expect(label).not.toHaveClass('is-unavailable');
    expect(label).toHaveAttribute('data-anchor-state', 'occluded');
    expect(line.style.display).toBe('');
    act(() => viewers[0].options.callbacks.onAnchor(null));
    expect(label).not.toBeVisible();
  });

  it('keeps the anchor at full precision for tools while drawing it rounded', () => {
    const { rerender, props } = renderViewport();
    rerender(<HeartViewport {...props} selectedId="small-cardiac-vein" />);
    const label = screen.getByTestId('hx-label');
    // The Phase 2A failure: 393.2205 hit the vein but the rounded 393.2 hit the inferior vena cava.
    act(() =>
      viewers[0].options.callbacks.onAnchor({
        x: 393.2204689581793,
        y: 492.93190621591845,
        centreX: 468,
        centreY: 310,
        state: 'visible',
        marginPx: 1.5,
        settled: false,
      })
    );
    expect(Number(label.dataset.anchorX)).toBe(393.2204689581793);
    expect(Number(label.dataset.anchorY)).toBe(492.93190621591845);
    expect(label).toHaveAttribute('data-anchor-settled', 'false');
    expect(document.querySelector('.hx-leader line')!.getAttribute('x1')).toBe('393.2');
  });

  it('says when the selected structure is outside the view and drops the leader line', () => {
    const { rerender, props } = renderViewport();
    rerender(<HeartViewport {...props} selectedId="left-ventricle" />);
    const label = screen.getByTestId('hx-label');
    act(() =>
      viewers[0].options.callbacks.onAnchor({
        x: -400,
        y: 150,
        centreX: 100,
        centreY: 150,
        state: 'unavailable',
        marginPx: 0,
        settled: true,
      })
    );
    expect(label).toBeVisible();
    expect(label).toHaveClass('is-unavailable');
    expect(label).not.toHaveClass('is-occluded');
    expect(within(label).getByText('Outside the current view')).toBeInTheDocument();
    expect(document.querySelector<SVGLineElement>('.hx-leader line')!.style.display).toBe('none');
    expect(document.querySelector<SVGCircleElement>('.hx-leader circle')!.style.display).toBe('none');
  });

  it('says a sliver is not clearly visible instead of marking it, and keeps the selection', () => {
    const { rerender, props } = renderViewport();
    rerender(<HeartViewport {...props} selectedId="left-inferior-pulmonary-vein" />);
    const label = screen.getByTestId('hx-label');
    const line = document.querySelector<SVGLineElement>('.hx-leader line')!;
    const dot = document.querySelector<SVGCircleElement>('.hx-leader circle')!;
    const base = { x: 521.5, y: 288.5, centreX: 468, centreY: 310, settled: true };
    // A zero-margin anchor (the review's front view of this vein): no marker that would sit on another vessel.
    act(() => viewers[0].options.callbacks.onAnchor({ ...base, state: 'unclear', marginPx: 0, home: null }));
    expect(label).toBeVisible();
    expect(label).toHaveTextContent('Left inferior pulmonary vein');
    expect(label).toHaveClass('is-unclear');
    expect(label).not.toHaveClass('is-occluded');
    expect(label).not.toHaveClass('is-unavailable');
    expect(label).toHaveAttribute('data-anchor-state', 'unclear');
    expect(
      within(label).getByText('Not clearly visible from this angle. Rotate the heart to locate it.')
    ).toBeInTheDocument();
    expect(line.style.display).toBe('none');
    expect(dot.style.display).toBe('none');
    expect(label).not.toHaveAttribute('data-home-x');
    // The selection itself is untouched: nothing was cleared or reported.
    expect(props.onSelect).not.toHaveBeenCalled();

    // The same structure from an angle where it is clearly visible: marker and line come back, the hint goes.
    const home = { x: 325.25, y: 276.5, marginPx: 6 };
    act(() =>
      viewers[0].options.callbacks.onAnchor({ ...base, x: 325.8, y: 276.4, state: 'visible', marginPx: 6, home })
    );
    expect(label).not.toHaveClass('is-unclear');
    expect(label).toHaveAttribute('data-anchor-state', 'visible');
    expect(line.style.display).toBe('');
    expect(dot.style.display).toBe('');
    // The click target for an empty selection is published separately from the (lifted) label anchor.
    expect(label).toHaveAttribute('data-home-x', '325.25');
    expect(label).toHaveAttribute('data-home-y', '276.5');
    expect(label).toHaveAttribute('data-home-margin', '6');
    act(() => viewers[0].options.callbacks.onAnchor({ ...base, state: 'visible', marginPx: 6, settled: false }));
    expect(label).not.toHaveAttribute('data-home-x');
  });

  it('reports selections made in the 3D view', () => {
    const { props } = renderViewport();
    act(() => viewers[0].options.callbacks.onSelect('superior-vena-cava'));
    expect(props.onSelect).toHaveBeenCalledWith('superior-vena-cava');
  });

  it('shows load progress, then an error with a retry that starts a fresh engine', () => {
    renderViewport();
    act(() => viewers[0].options.callbacks.onProgress(0.42));
    expect(screen.getByRole('status')).toHaveTextContent('Loading the heart model (42%)');
    act(() => viewers[0].options.callbacks.onState('error', 'The model could not be downloaded (HTTP 404).'));
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('HTTP 404');
    expect(alert).toHaveTextContent('The list of structures still works.');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(viewers[0].dispose).toHaveBeenCalledTimes(1);
    expect(viewers).toHaveLength(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('explains when WebGL 2 is unavailable', () => {
    renderViewport();
    act(() => viewers[0].options.callbacks.onState('unsupported'));
    expect(screen.getByRole('status')).toHaveTextContent('This browser cannot show the 3D view');
    expect(screen.queryByTestId('hx-provenance')).toBeNull();
  });

  it('shows the donor-geometry provenance badge whenever the model is on view', () => {
    const { rerender, props } = renderViewport();
    expect(screen.queryByTestId('hx-provenance')).toBeNull();
    act(() => viewers[0].options.callbacks.onState('ready'));
    expect(screen.getByTestId('hx-provenance')).toHaveTextContent('Donor geometry · HRA/VHM');
    rerender(<HeartViewport {...props} selectedId="left-ventricle" inspectedId="left-ventricle" />);
    expect(screen.getByTestId('hx-provenance')).toHaveTextContent('Donor geometry · HRA/VHM');
  });

  it('passes Inspect to the engine, ending an inspection before changing the selection', () => {
    const { rerender, props } = renderViewport();
    const calls: string[] = [];
    viewers[0].inspect = jest.fn((id: string | null) => calls.push(`inspect:${id}`));
    viewers[0].select = jest.fn((id: string | null) => calls.push(`select:${id}`));
    rerender(<HeartViewport {...props} selectedId="left-ventricle" inspectedId="left-ventricle" />);
    expect(viewers[0].inspect).toHaveBeenLastCalledWith('left-ventricle');
    calls.length = 0;
    rerender(<HeartViewport {...props} selectedId="right-ventricle" inspectedId={null} />);
    expect(calls).toEqual(['inspect:null', 'select:right-ventricle']);
  });

  it('gives a new engine the current inspection (after a retry)', () => {
    renderViewport({ selectedId: 'left-ventricle', inspectedId: 'left-ventricle' });
    expect(viewers[0].select).toHaveBeenCalledWith('left-ventricle');
    expect(viewers[0].inspect).toHaveBeenCalledWith('left-ventricle');
  });

  it('shows a breadcrumb while inspecting, whose "Heart" button leaves the inspection', () => {
    const onExitInspect = jest.fn();
    const { rerender, props } = renderViewport({ onExitInspect });
    act(() => viewers[0].options.callbacks.onState('ready'));
    expect(screen.queryByRole('navigation', { name: 'Inspect location' })).toBeNull();
    rerender(
      <HeartViewport {...props} selectedId="left-ventricle" inspectedId="left-ventricle" inspectedGroupLabel="Chambers" />
    );
    const crumbs = screen.getByRole('navigation', { name: 'Inspect location' });
    expect(crumbs).toHaveTextContent('Heart');
    expect(crumbs).toHaveTextContent('Chambers');
    expect(within(crumbs).getByText('Left ventricle')).toHaveAttribute('aria-current', 'page');
    expect(document.querySelector('.hx-viewport')).toHaveAttribute('data-mode', 'inspecting');
    fireEvent.click(within(crumbs).getByRole('button', { name: 'Heart' }));
    expect(onExitInspect).toHaveBeenCalledTimes(1);
  });

  it('forwards Inspect requests made in the 3D view', () => {
    const onInspect = jest.fn();
    renderViewport({ onInspect });
    act(() => viewers[0].options.callbacks.onInspect!('left-ventricle'));
    expect(onInspect).toHaveBeenCalledWith('left-ventricle');
  });

  describe('section (B5)', () => {
    const sectioned = { selectedId: 'left-ventricle', inspectedId: 'left-ventricle', inspectedGroupLabel: 'Chambers' };

    it('passes the section to the engine after the inspection, and removes it before leaving', () => {
      const { rerender, props } = renderViewport();
      const calls: string[] = [];
      viewers[0].inspect = jest.fn((id: string | null) => calls.push(`inspect:${id}`));
      viewers[0].section = jest.fn((mm: number | null) => calls.push(`section:${mm}`));
      viewers[0].select = jest.fn((id: string | null) => calls.push(`select:${id}`));
      rerender(<HeartViewport {...props} {...sectioned} sectionMm={45} />);
      expect(calls).toEqual(['inspect:left-ventricle', 'section:45', 'select:left-ventricle']);
      calls.length = 0;
      rerender(<HeartViewport {...props} {...sectioned} sectionMm={60} />);
      expect(calls).toEqual(['section:60']);
      calls.length = 0;
      rerender(<HeartViewport {...props} selectedId="right-ventricle" inspectedId={null} sectionMm={null} />);
      expect(calls).toEqual(['inspect:null', 'section:null', 'select:right-ventricle']);
    });

    it('gives a new engine the current section (after a retry)', () => {
      renderViewport({ ...sectioned, sectionMm: 30 });
      expect(viewers[0].inspect).toHaveBeenCalledWith('left-ventricle');
      expect(viewers[0].section).toHaveBeenCalledWith(30);
    });

    it('shows an accessible slider from apex to base, with the position in words', () => {
      const onSectionMove = jest.fn();
      renderViewport({ ...sectioned, sectionMm: 45, onSectionMove });
      act(() => viewers[0].options.callbacks.onState('ready'));
      const slider = screen.getByRole('slider', { name: 'Section position along the long axis' });
      expect(slider).toHaveAttribute('min', String(LV_SECTION.minMm));
      expect(slider).toHaveAttribute('max', String(LV_SECTION.maxMm));
      expect(slider).toHaveAttribute('step', String(LV_SECTION.stepMm));
      expect(slider).toHaveValue('45');
      expect(slider).toHaveAttribute('aria-valuetext', 'Mid-ventricular third, 45 mm from the apex');
      expect(screen.getByRole('group', { name: 'Section plane' })).toHaveTextContent('Apex');
      expect(screen.getByRole('group', { name: 'Section plane' })).toHaveTextContent('Base');
      fireEvent.change(slider, { target: { value: '70' } });
      expect(onSectionMove).toHaveBeenCalledWith(70);
    });

    it('resets the plane, and disables Reset where it already is', () => {
      const onSectionReset = jest.fn();
      const { rerender, props } = renderViewport({ ...sectioned, sectionMm: 45, onSectionReset });
      act(() => viewers[0].options.callbacks.onState('ready'));
      expect(screen.getByRole('button', { name: 'Reset section' })).toBeDisabled();
      rerender(<HeartViewport {...props} sectionMm={20} />);
      fireEvent.click(screen.getByRole('button', { name: 'Reset section' }));
      expect(onSectionReset).toHaveBeenCalledTimes(1);
    });

    it('describes the measured cut only for the position the plane rests at, and says it is computed, not layered', () => {
      const { rerender, props } = renderViewport({ ...sectioned, sectionMm: 45 });
      act(() => viewers[0].options.callbacks.onState('ready'));
      const readout = screen.getByTestId('hx-section-readout');
      expect(readout).not.toHaveTextContent('cavity');
      act(() => viewers[0].options.callbacks.onSection!({ mm: 45, solids: 1, holes: 1, wallAreaMm2: 1561.85, holeAreaMm2: 597.61 }));
      expect(readout).toHaveTextContent('The cut goes through the wall all the way round the cavity.');
      rerender(<HeartViewport {...props} sectionMm={8} />);
      expect(screen.getByTestId('hx-section-readout')).not.toHaveTextContent('cavity');
      act(() => viewers[0].options.callbacks.onSection!({ mm: 8, solids: 1, holes: 0, wallAreaMm2: 617.82, holeAreaMm2: 0 }));
      expect(screen.getByTestId('hx-section-readout')).toHaveTextContent('Solid wall: in this model the cavity has not begun');
      expect(screen.getByTestId('hx-section')).toHaveTextContent('Cut face computed from the donor surface; one flat colour, no tissue layers.');
      expect(screen.getByTestId('hx-provenance')).toHaveTextContent('Donor geometry · HRA/VHM');
    });

    it('extends the breadcrumb with the section; the structure name removes it, "Heart" leaves everything', () => {
      const onExitSection = jest.fn();
      const onExitInspect = jest.fn();
      renderViewport({ ...sectioned, sectionMm: 45, onExitSection, onExitInspect });
      act(() => viewers[0].options.callbacks.onState('ready'));
      const crumbs = screen.getByRole('navigation', { name: 'Inspect location' });
      expect(within(crumbs).getByText('Section')).toHaveAttribute('aria-current', 'page');
      expect(document.querySelector('.hx-viewport')).toHaveAttribute('data-mode', 'sectioning');
      fireEvent.click(within(crumbs).getByRole('button', { name: 'Left ventricle' }));
      expect(onExitSection).toHaveBeenCalledTimes(1);
      fireEvent.click(within(crumbs).getByRole('button', { name: 'Heart' }));
      expect(onExitInspect).toHaveBeenCalledTimes(1);
    });

    it('shows no section control without an inspection', () => {
      renderViewport({ selectedId: 'left-ventricle', sectionMm: 45 });
      act(() => viewers[0].options.callbacks.onState('ready'));
      expect(screen.queryByTestId('hx-section')).toBeNull();
    });
  });
});
