/**
 * The sidebar shows the six main sections. Available modules link to real pages; planned ones are marked
 * "Coming Soon" and are not links. The current section and page are marked, and the Research and About pages render.
 */
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { AppShell, AppSidebar } from '../src/components/shell/AppNav';
import { NAV_SECTIONS } from '../src/components/shell/navigation';
import ResearchPage from '../src/app/research/page';
import AboutPage from '../src/app/about/page';
import ResearchStudioPage from '../src/app/research-studio/page';

let mockPath = '/';
jest.mock('next/navigation', () => ({
  ...jest.requireActual('next/navigation'),
  usePathname: () => mockPath,
}));

const SECTIONS = [
  'Cardiovascular Assessment',
  '3D Heart Explorer',
  'Heart Health Knowledge Centre',
  'AI Heart Assistant',
  'Global Cardiovascular Intelligence',
  'Research Studio',
];

const nav = () => screen.getByRole('navigation', { name: 'Main Navigation' });
const toggle = (name: string) => within(nav()).getByRole('button', { name: new RegExp(`^${name}`) });

describe('Sidebar navigation', () => {
  beforeEach(() => {
    mockPath = '/';
  });

  it('shows the six main sections in order, each as an expandable control', () => {
    render(<AppSidebar />);
    const toggles = within(nav()).getAllByRole('button');
    expect(toggles.map((b) => b.querySelector('.cv-nav-label')?.textContent)).toEqual(SECTIONS);
    for (const b of toggles) expect(b).toHaveAttribute('aria-expanded', 'false');
    expect(NAV_SECTIONS.map((s) => s.label)).toEqual(SECTIONS);
  });

  it('expands and collapses a section', () => {
    render(<AppSidebar />);
    const research = toggle('Research Studio');
    fireEvent.click(research);
    expect(research).toHaveAttribute('aria-expanded', 'true');
    const panel = document.getElementById(research.getAttribute('aria-controls')!)!;
    expect(panel).toBeVisible();
    fireEvent.click(research);
    expect(research).toHaveAttribute('aria-expanded', 'false');
    expect(panel).not.toBeVisible();
  });

  it('links only the modules that exist; planned ones say Coming Soon', () => {
    render(<AppSidebar />);
    fireEvent.click(toggle('Research Studio'));
    const panel = document.getElementById('cv-nav-research')!;
    expect(within(panel).getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Research Overview', '/research-studio'],
      ['Research & Evidence', '/research'],
      ['Model Evaluations', '/research/evaluations'],
    ]);
    for (const name of ['Dataset Explorer', 'Model Laboratory', 'Research Projects', 'Literature Library', 'Publications']) {
      const item = within(panel).getByText(name);
      expect(item.closest('a')).toBeNull();
      expect(item).toHaveTextContent('Coming Soon');
    }
  });

  it.each(['AI Heart Assistant', 'Global Cardiovascular Intelligence'])(
    'marks %s as coming soon without linking anywhere',
    (name) => {
      render(<AppSidebar />);
      const button = toggle(name);
      expect(button).toHaveTextContent('Soon');
      fireEvent.click(button);
      const panel = document.getElementById(button.getAttribute('aria-controls')!)!;
      expect(panel).toHaveTextContent('Coming Soon');
      expect(within(panel).queryAllByRole('link')).toHaveLength(0);
    }
  );

  it.each([
    ['/assessment', 'Cardiovascular Assessment', 'Assessment Studio'],
    ['/about', 'Cardiovascular Assessment', 'How the Estimate Works'],
    ['/research-studio', 'Research Studio', 'Research Overview'],
    ['/research', 'Research Studio', 'Research & Evidence'],
    ['/research/evaluations', 'Research Studio', 'Model Evaluations'],
    ['/explorer', '3D Heart Explorer', 'Heart Explorer'],
    ['/knowledge', 'Heart Health Knowledge Centre', 'Topics and Inputs'],
    ['/knowledge/thallium-stress-test', 'Heart Health Knowledge Centre', 'Topics and Inputs'],
  ])('on %s opens %s and marks %s as the current page', (path, section, page) => {
    mockPath = path;
    render(<AppSidebar />);
    expect(toggle(section)).toHaveAttribute('aria-expanded', 'true');
    expect(toggle(section).closest('li')).toHaveClass('is-active');
    const current = within(nav()).getAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page');
    expect(current.map((l) => l.textContent)).toEqual([page]);
  });

  it('shows the section and page in the header and opens the drawer from the menu button', () => {
    mockPath = '/research/evaluations';
    render(<AppShell>content</AppShell>);
    expect(screen.getByRole('banner')).toHaveTextContent('Research Studio/Model Evaluations');
    const menu = screen.getByRole('button', { name: 'Open navigation' });
    fireEvent.click(menu);
    expect(menu).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(screen.getByRole('button', { name: 'Close navigation' }), { key: 'Escape' });
    expect(menu).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('Expandable sidebar', () => {
  beforeEach(() => {
    mockPath = '/';
    localStorage.clear();
    jest.useFakeTimers();
  });
  afterEach(() => jest.useRealTimers());

  const rail = () => document.querySelector('.cv-rail')!;

  it('expands after the pointer rests on it and collapses when it leaves', () => {
    render(<AppSidebar />);
    expect(rail()).toHaveAttribute('data-expanded', 'false');
    fireEvent.mouseEnter(rail());
    expect(rail()).toHaveAttribute('data-expanded', 'false');
    act(() => { jest.advanceTimersByTime(400); });
    expect(rail()).toHaveAttribute('data-expanded', 'true');
    fireEvent.mouseLeave(rail());
    act(() => { jest.advanceTimersByTime(400); });
    expect(rail()).toHaveAttribute('data-expanded', 'false');
  });

  it('shows a tooltip for a collapsed icon, naming unfinished sections as Coming Soon', () => {
    render(<AppSidebar />);
    fireEvent.mouseEnter(toggle('AI Heart Assistant'));
    expect(screen.getByText('AI Heart Assistant (Coming Soon)')).toHaveClass('cv-tip');
    fireEvent.mouseLeave(toggle('AI Heart Assistant'));
    expect(document.querySelector('.cv-tip')).toBeNull();
  });

  it('keeps itself open while pinned and remembers the choice', () => {
    render(<AppShell>content</AppShell>);
    const pin = screen.getByRole('button', { name: 'Pin sidebar open' });
    expect(pin).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(pin);
    expect(screen.getByRole('button', { name: 'Unpin sidebar' })).toHaveAttribute('aria-pressed', 'true');
    expect(rail()).toHaveAttribute('data-expanded', 'true');
    expect(localStorage.getItem('cv-sidebar-pinned')).toBe('1');
    fireEvent.mouseLeave(rail());
    act(() => { jest.advanceTimersByTime(400); });
    expect(rail()).toHaveAttribute('data-expanded', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Unpin sidebar' }));
    expect(rail()).toHaveAttribute('data-expanded', 'false');
  });
});

describe('Research Studio overview', () => {
  beforeEach(() => {
    mockPath = '/research-studio';
  });

  it('separates available modules from planned ones', () => {
    render(<ResearchStudioPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Research Studio' })).toBeInTheDocument();
    const available = screen.getByRole('heading', { level: 2, name: 'Available now' }).closest('section')!;
    const main = within(available).getAllByRole('link').filter((l) => l.classList.contains('rs-card'));
    expect(main.map((l) => l.getAttribute('href'))).toEqual(['/research', '/research/evaluations']);
    const planned = screen.getByRole('heading', { level: 2, name: 'Planned' }).closest('section')!;
    expect(within(planned).queryAllByRole('link')).toHaveLength(0);
    expect(within(planned).getAllByText('Coming Soon')).toHaveLength(5);
  });
});

describe('Research page', () => {
  beforeEach(() => {
    mockPath = '/research';
  });

  it('renders the evidence sections', () => {
    render(<ResearchPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Research & Evidence' })).toBeInTheDocument();
    for (const name of [
      'An auditable model, not a black box',
      'What has been done, in order',
      'How the training recipe performs on its own data',
      'Reading a probability and its explanation',
      'Where the evidence stops',
      'Read the sources',
    ]) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
  });

  it('reports the H2.1 figures exactly as published, framed as development-cohort results', () => {
    render(<ResearchPage />);
    const table = screen.getByRole('table');
    const row = (name: string) => within(table).getByRole('row', { name: new RegExp(`^${name}`) });
    expect(row('ROC-AUC')).toHaveTextContent('0.911');
    expect(row('Calibration slope')).toHaveTextContent('1.267');
    expect(row('Calibration slope')).toHaveTextContent('1.003');
    expect(row('Brier score')).toHaveTextContent('0.117');
    expect(row('Log loss')).toHaveTextContent('0.380');
    expect(screen.getByText(/These are development-cohort results, not external validation/)).toBeInTheDocument();
  });

  it('links every source to a file in the project repository, opening in a new tab', () => {
    render(<ResearchPage />);
    const docs = screen.getByRole('heading', { level: 2, name: 'Read the sources' }).closest('section')!;
    const links = within(docs).getAllByRole('link');
    expect(links.length).toBeGreaterThanOrEqual(10);
    for (const link of links) {
      expect(link.getAttribute('href')).toMatch(/^https:\/\/github\.com\/septilex\/CardioVanta\/blob\//);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link.getAttribute('rel')).toContain('noopener');
    }
  });
});

describe('About page', () => {
  beforeEach(() => {
    mockPath = '/about';
  });

  it('renders identity, workflow and the intended-use statement', () => {
    render(<AboutPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'About CardioVanta' })).toBeInTheDocument();
    expect(screen.getByText('Understand the CAD estimate, its explanation and its limits.')).toBeInTheDocument();
    const flow = screen.getByRole('heading', { level: 2, name: 'From measurements to an explained estimate' }).closest('section')!;
    expect(within(flow).getAllByRole('listitem').map((li) => li.querySelector('h3')?.textContent)).toEqual([
      'Clinical inputs',
      'Feature processing',
      'Machine-learning model',
      'Probability estimation',
      'Explanation',
    ]);
    expect(
      screen.getByText(/not clinically validated and must not be used for diagnosis, treatment decisions or emergency medical decisions/)
    ).toBeInTheDocument();
  });

  it('links on to Research, the assessment and Overview', () => {
    render(<AboutPage />);
    const next = screen.getByRole('navigation', { name: 'Continue' });
    expect(within(next).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['/research', '/assessment', '/']);
  });
});
