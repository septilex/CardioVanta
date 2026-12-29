/**
 * The sidebar shows the main sections, each one press away, and every entry links to a page that exists. The current section and page are marked, and the Research and About pages render.
 */
import fs from 'fs';
import path from 'path';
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
  ['Case Studio', '/case'],
  ['Ask Maya', '/chat'],
  ['Assessment', '/assessment'],
  ['3D Heart Explorer', '/explorer'],
  ['Your Pulse', '/pulse'],
  ['Knowledge Centre', '/knowledge'],
  ['Research Studio', '/research-studio'],
];

const nav = () => screen.getByRole('navigation', { name: 'Main Navigation' });
const main = (name: string) => within(nav()).getByText(name, { selector: '.cv-nav-label' }).closest('a')!;
const toggle = (name: string) => within(nav()).getByRole('button', { name: `More in ${name}` });

describe('Sidebar navigation', () => {
  beforeEach(() => {
    mockPath = '/';
  });

  it('shows the main sections in order, each opening with one press', () => {
    render(<AppSidebar />);
    const links = [...nav().querySelectorAll('.cv-nav-main')];
    expect(links.map((l) => [l.querySelector('.cv-nav-label')?.textContent, l.getAttribute('href')])).toEqual(SECTIONS);
    expect(links.map((l) => l.textContent)).toEqual(SECTIONS.map(([name]) => name)); // the name, and nothing else
  });

  it('lists pages only for the sections that have more than one', () => {
    render(<AppSidebar />);
    const toggles = within(nav()).getAllByRole('button');
    expect(toggles.map((b) => b.getAttribute('aria-label'))).toEqual(['More in Assessment', 'More in Research Studio']);
    for (const b of toggles) expect(b).toHaveAttribute('aria-expanded', 'false');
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

  it('links only to pages that exist, with no unfinished entries', () => {
    render(<AppSidebar />);
    fireEvent.click(toggle('Research Studio'));
    const panel = document.getElementById('cv-nav-research')!;
    expect(within(panel).getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Research Overview', '/research-studio'],
      ['Research & Evidence', '/research'],
      ['Model Evaluations', '/research/evaluations'],
    ]);
    for (const { href } of NAV_SECTIONS.flatMap((s) => s.items)) {
      expect(fs.existsSync(path.join(__dirname, '../src/app', href, 'page.tsx'))).toBe(true);
    }
    expect(NAV_SECTIONS.every((s) => s.items.length > 0)).toBe(true);
    expect(nav()).not.toHaveTextContent(/soon/i);
  });

  it.each([
    ['/assessment', 'Assessment', 'Assessment Studio'],
    ['/about', 'Assessment', 'How the Estimate Works'],
    ['/research-studio', 'Research Studio', 'Research Overview'],
    ['/research', 'Research Studio', 'Research & Evidence'],
    ['/research/evaluations', 'Research Studio', 'Model Evaluations'],
  ])('on %s opens %s and marks %s as the current page', (path, section, page) => {
    mockPath = path;
    render(<AppSidebar />);
    expect(toggle(section)).toHaveAttribute('aria-expanded', 'true');
    expect(toggle(section).closest('li')).toHaveClass('is-active');
    const current = within(nav()).getAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page');
    expect(current.map((l) => l.textContent)).toEqual([page]);
  });

  it.each([
    ['/case', 'Case Studio'],
    ['/chat', 'Ask Maya'],
    ['/explorer', '3D Heart Explorer'],
    ['/knowledge', 'Knowledge Centre'],
    ['/knowledge/thallium-stress-test', 'Knowledge Centre'],
  ])('on %s marks %s itself as the current page', (path, section) => {
    mockPath = path;
    render(<AppSidebar />);
    expect(main(section).closest('li')).toHaveClass('is-active');
    const current = within(nav()).getAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page');
    expect(current).toEqual([main(section)]);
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

  it('shows a tooltip naming the section for a collapsed icon', () => {
    render(<AppSidebar />);
    fireEvent.mouseEnter(main('Research Studio'));
    expect(document.querySelector('.cv-tip')).toHaveTextContent('Research Studio');
    fireEvent.mouseLeave(main('Research Studio'));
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

  it('lists the research pages and nothing unfinished', () => {
    render(<ResearchStudioPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Research Studio' })).toBeInTheDocument();
    const available = screen.getByRole('heading', { level: 2, name: 'Research pages' }).closest('section')!;
    const main = within(available).getAllByRole('link').filter((l) => l.classList.contains('rs-card'));
    expect(main.map((l) => l.getAttribute('href'))).toEqual(['/research', '/research/evaluations']);
    expect(screen.queryByText(/coming soon|planned/i)).toBeNull();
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
