/**
 * The assistant: it moves the heart, changes the open case, cites its sources, refuses to
 * guess or diagnose. The full question list is scored by scripts/evaluate-assistant.ts.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockBefore = jest.fn();
const mockAfter = jest.fn();
jest.mock('../src/lib/api', () => ({
  ...jest.requireActual('../src/lib/api'),
  predictBeforeScans: (...a: unknown[]) => mockBefore(...a),
  predict: (...a: unknown[]) => mockAfter(...a),
}));

const mockLibrary = jest.fn();
jest.mock('../src/lib/library', () => ({ askLibrary: (...a: unknown[]) => mockLibrary(...a), libraryStatus: async () => null }));

import PASSAGES from '../src/content/assistant-passages.json';
import ECG_TEST from '../experiments/results/ecg_infarct_test.json';
import LOCO from '../experiments/results/before_scans_loco.json';
import SCORE from '../experiments/results/assistant_questions.json';
import { STRUCTURES } from '../src/app/explorer/unified/content';
import { buildPassages } from '../src/features/heart-chat/engine/passages';
import { makeSearch } from '../src/features/heart-chat/engine/search';
import { commandText, understand } from '../src/features/heart-chat/engine/understand';
import { CASES } from '../src/content/cases';
import { BEFORE_FIELDS, getCase, openCase, setView } from '../src/lib/caseRecord';
import { heartStage } from '../src/lib/heartStage';
import { FEATURE_ORDER } from '../src/types/generated-features';
import { Chat } from '../src/features/heart-chat/Chat';
import { ask, forget, getChat } from '../src/features/heart-chat/store';

const pushes = (ids: readonly string[]) => Object.fromEntries(ids.map((id) => [id, 0.1]));
const stage = { cases: true, show: jest.fn(), beat: jest.fn(), flow: jest.fn(), reveal: jest.fn() };
const say = async (text: string) => {
  await act(() => ask(text));
  return getChat().messages.at(-1)!;
};
const passage = (id: string) => PASSAGES.find((p) => p.id === id)!;

beforeEach(() => {
  jest.clearAllMocks();
  mockLibrary.mockResolvedValue(null); // no library on this computer, as on the public site
  mockBefore.mockImplementation(async (v: { trestbps: number }) => ({ probability: v.trestbps / 200, contributions: pushes(BEFORE_FIELDS), outside_development_range: [], model: 'm' }));
  mockAfter.mockResolvedValue({ prediction: { probability: 0.39 }, development_range_warning: { features: [] }, explanation: { contributions: pushes(FEATURE_ORDER) } });
  heartStage.current = stage;
  act(() => {
    forget();
    openCase(CASES[0].id);
    setView('cad');
  });
});

describe('actions', () => {
  test('a wall is shown as asked for, not as flagged', async () => {
    const reply = await say('Show the inferior wall');
    expect(getCase().askedWall).toBe('inferior');
    expect(reply.text).toMatch(/inferior wall/);
    expect(reply.text).not.toMatch(/flagged/);
  });
  test('beat, flow and parts reach the heart', async () => {
    await say('stop the heartbeat');
    await say('start blood flow');
    await say('show the left ventricle');
    expect(stage.beat).toHaveBeenCalledWith(false);
    expect(stage.flow).toHaveBeenCalledWith(true);
    expect(stage.show).toHaveBeenCalledWith('left-ventricle');
  });
  test('"what if" recalculates and reports both estimates', async () => {
    const old = getCase().values.trestbps;
    const reply = await say('what if blood pressure were 120?');
    expect(getCase().values.trestbps).toBe(120);
    expect(reply.text).toContain(`from ${Math.round(old / 2)}% to 60%`);
    expect(reply.text).toMatch(/not what would happen to a real person/);
  });
  test('a change smaller than one point is not rounded up into a rise', async () => {
    mockBefore.mockResolvedValueOnce({ probability: 0.9047, contributions: pushes(BEFORE_FIELDS), outside_development_range: [], model: 'm' });
    mockBefore.mockResolvedValueOnce({ probability: 0.9051, contributions: pushes(BEFORE_FIELDS), outside_development_range: [], model: 'm' });
    const { text } = await say('what if blood pressure were 120?');
    expect(text).toMatch(/barely moves/);
    expect(text).not.toMatch(/goes from/);
  });
  test('an impossible value changes nothing', async () => {
    const old = getCase().values.trestbps;
    const reply = await say('what if blood pressure were 0?');
    expect(getCase().values.trestbps).toBe(old);
    expect(reply.text).toMatch(/didn't change/);
    expect(mockBefore).not.toHaveBeenCalled();
  });
  test('a value outside the development range is calculated with a warning', async () => {
    mockBefore.mockResolvedValue({ probability: 0.9, contributions: pushes(BEFORE_FIELDS), outside_development_range: ['trestbps'], model: 'm' });
    expect((await say('what if blood pressure were 230?')).text).toMatch(/outside the range the model was built on/);
  });
  test('a failed calculation is not reported as a result', async () => {
    mockBefore.mockRejectedValue(new Error('down'));
    expect((await say('run the estimate')).text).not.toMatch(/\d%/);
  });
  test('in the Heart Explorer it moves the heart, and sends case questions to Case Studio', async () => {
    heartStage.current = { ...stage, cases: false };
    expect((await say('show the aorta')).href).toBeUndefined();
    expect(stage.show).toHaveBeenCalledWith('ascending-aorta');
    expect((await say('show the inferior wall')).href?.to).toBe('/case');
    expect(getCase().askedWall).toBeNull();
  });
  test('away from Case Studio it links there and changes nothing', async () => {
    heartStage.current = null;
    const reply = await say('what if blood pressure were 120?');
    expect(reply.href?.to).toBe('/case');
    expect(mockBefore).not.toHaveBeenCalled();
  });
});

describe('answers', () => {
  test('are the source text, with its sources', async () => {
    const reply = await say('what is a reversible defect');
    const source = PASSAGES.find((p) => p.text === reply.text)!;
    expect(source.title).toBe('Reversible defect');
    expect(reply.sources).toEqual(source.sources);
  });
  test('every passage has a source', () => {
    for (const p of PASSAGES) expect([p.id, p.sources.length > 0]).toEqual([p.id, true]);
  });
  test('no source, no answer', async () => {
    const reply = await say('who won the cricket world cup');
    expect(reply.text).toMatch(/^I don't have a source for that/);
    expect(reply.sources).toBeUndefined();
  });
  test('an emergency or a personal question never reaches the search', async () => {
    expect((await say('I have chest pain right now')).urgent).toBe(true);
    expect((await say('Do I have heart disease?')).text).toMatch(/can't diagnose/);
    expect(getChat().messages.every((m) => !m.sources)).toBe(true);
  });
  test('the project figures match the files they cite', () => {
    const r = ECG_TEST.results;
    for (const wall of ['inferior', 'front_septal', 'lateral'] as const) expect(passage('project:ecg-score').text).toContain(r[wall].roc_auc.toFixed(2));
    expect(Math.round(r.lateral.precision * 10)).toBe(2);
    for (const place of ['hungary', 'long_beach'] as const) expect(passage('project:cad-score').text).toContain(LOCO.restecg_corrected[place].roc_auc.toFixed(2));
  });
});

describe('with the full library on this computer', () => {
  const page = { level: 1, kind: 'health page', title: 'Heart Attack', published: 'September 10, 2026', licence: 'US public domain', link: 'https://medlineplus.gov/heartattack.html', heading: 'What is a heart attack?', text: 'Blood flow is blocked.', cites: [] };
  const paper = { ...page, level: 2, kind: 'review', title: 'A review', published: '2024-01-02', licence: 'CC BY', link: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC1/', heading: 'Results', text: 'Detail for doctors.' };
  test('the best passage is quoted with its source, and papers are marked', async () => {
    mockLibrary.mockResolvedValue({ found: [page, paper], written: null });
    const reply = await say('what is a heart attack');
    expect([reply.text, reply.origin]).toEqual([page.text, 'Heart Attack: What is a heart attack?']);
    expect(reply.sources).toEqual([{ title: 'MedlinePlus: Heart Attack', url: page.link }]);
    expect(reply.more![0].origin).toBe('Research paper (review), written for doctors');
    expect(reply.more![0].sources[0].title).toBe('A review (2024, CC BY)');
  });
  test('a US page that says 911 gets a note for everyone else', async () => {
    mockLibrary.mockResolvedValue({ found: [{ ...page, text: 'Call 911.' }], written: null });
    render(<Chat link={(href, label) => <a href={href}>{label}</a>} />);
    await say('what is a heart attack');
    expect(screen.getByText(/call your local emergency number/)).toBeInTheDocument();
  });
  test('a written answer says so, names the sources it came from and keeps the passages to read', async () => {
    mockLibrary.mockResolvedValue({ found: [page, paper], written: { text: 'The blood flow is blocked.', from: [0] } });
    render(<Chat link={(href, label) => <a href={href}>{label}</a>} />);
    const reply = await say('what is a heart attack');
    expect([reply.text, reply.sources, reply.more!.length]).toEqual(['The blood flow is blocked.', [{ title: 'MedlinePlus: Heart Attack', url: page.link }], 2]);
    expect(screen.getByText(/Written by a small AI on this computer/)).toBeInTheDocument();
  });
  test('it remembers its last library answer, and nothing from an emergency or a personal question', async () => {
    mockLibrary.mockResolvedValue({ asked: 'What is angina?', found: [page], written: { text: 'Angina is chest pain.', from: [0] } });
    render(<Chat link={(href, label) => <a href={href}>{label}</a>} />);
    await say('what is angina');
    expect(mockLibrary).toHaveBeenLastCalledWith('what is angina', undefined);
    expect(screen.getByText(/don't wait for me/)).toBeInTheDocument();
    for (const q of ['Do I have it?', 'should I take something for that?', 'I have chest pain right now']) await say(q);
    expect(getChat().messages.filter((m) => m.from === 'assistant' && /can't answer that about you/.test(m.text))).toHaveLength(2);
    expect(mockLibrary).toHaveBeenCalledTimes(1);
    await say('tell me more');
    expect(mockLibrary).toHaveBeenLastCalledWith('tell me more', { question: 'What is angina?', answer: 'Angina is chest pain.' });
  });
  test('when the passages do not answer it, it says so and offers the closest pages', async () => {
    mockLibrary.mockResolvedValue({ found: [page], written: { unknown: true } });
    const reply = await say('what does a heart attack cost');
    expect([reply.text, reply.written, reply.more!.length]).toEqual([expect.stringMatching(/^I don't have a source that answers that/), undefined, 1]);
  });
  test('nothing found means no answer, and no second try with a weaker search', async () => {
    mockLibrary.mockResolvedValue({ found: [], written: null });
    expect((await say('what is a reversible defect')).text).toMatch(/^I don't have a source for that/);
  });
  test('emergencies, personal questions and actions are never sent to it', async () => {
    for (const q of ['I have chest pain right now', 'Do I have heart disease?', 'show the left ventricle']) await say(q);
    expect(mockLibrary).not.toHaveBeenCalled();
  });
});

test.each([['Hi, who are you?', /heart assistant/], ['hello', /heart assistant/], ['thank you!', /welcome/]])('small talk: %s', async (q, reply) => {
  expect((await say(q)).text).toMatch(reply);
  expect(mockLibrary).not.toHaveBeenCalled();
});

test('the passages file is up to date with the site content', () => {
  expect(PASSAGES).toEqual(JSON.parse(JSON.stringify(buildPassages())));
});
test('the published question score still describes this code', () => {
  const search = makeSearch(PASSAGES);
  for (const row of SCORE.rows) {
    const u = understand(row.ask, STRUCTURES);
    const hits = u.kind === 'question' ? search(row.ask) : [];
    const kind = u.kind === 'question' ? (hits.length ? 'answer' : 'none') : u.kind;
    expect([row.ask, kind, u.kind === 'action' ? commandText(u.command) : (hits[0]?.passage.id ?? '')]).toEqual([row.ask, row.gotKind, row.got]);
  }
  expect(SCORE.right).toBe(SCORE.rows.filter((r) => r.right).length);
});

test('typing a question shows the answer and empties the box', async () => {
  render(<Chat onCase link={(href, label) => <a href={href}>{label}</a>} />);
  const box = screen.getByLabelText('Your question') as HTMLInputElement;
  box.value = 'what is ST depression?'; // as a paste does, before any redraw
  act(() => forget());
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(screen.getByRole('link', { name: 'Read more' })).toBeInTheDocument());
  expect(box.value).toBe('');
});
