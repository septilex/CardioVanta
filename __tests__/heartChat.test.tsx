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
import { boldWords } from '../src/features/heart-chat/engine/keywords';
import FACTS from '../src/content/facts.json';
import LESSONS from '../src/content/lessons.json';
import TALK from '../src/content/talk.json';
import { GROUPS, sceneOf } from '../src/features/heart-chat/engine/scene';
import { factsFor, partAsked, partExplained, stepsOf } from '../src/features/heart-chat/engine/explain';
import { factsOf } from '../src/app/explorer/unified/facts';
import { placeOf } from '../src/features/heart-chat/engine/subject';
import TURNS from '../src/content/anatomy/heart-anatomy-v3.turns.json';
import { MANIFEST, isInner, viewOf } from '../src/app/explorer/unified/content';
import { CASES } from '../src/content/cases';
import { BEFORE_FIELDS, getCase, openCase, setView } from '../src/lib/caseRecord';
import { heartStage } from '../src/lib/heartStage';
import { FEATURE_ORDER } from '../src/types/generated-features';
import { Chat, opening } from '../src/features/heart-chat/Chat';
import { Talk } from '../src/features/heart-chat/Talk';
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
    expect(screen.getByText(/Call your local emergency number/)).toBeInTheDocument();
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
    expect(mockLibrary).toHaveBeenLastCalledWith('what is angina', undefined, expect.anything());
    expect(screen.getByText(/don't wait for me/)).toBeInTheDocument();
    for (const q of ['Do I have it?', 'should I take something for that?', 'I have chest pain right now']) await say(q);
    expect(getChat().messages.filter((m) => m.from === 'assistant' && /can't answer that about you/.test(m.text))).toHaveLength(2);
    expect(mockLibrary).toHaveBeenCalledTimes(1);
    await say('tell me more');
    expect(mockLibrary).toHaveBeenLastCalledWith('tell me more', { question: 'What is angina?', answer: 'Angina is chest pain.' }, expect.anything());
  });
  test('when the passages do not answer it, it says so and offers the closest pages', async () => {
    mockLibrary.mockResolvedValue({ found: [page], written: { unknown: true } });
    const reply = await say('what does a heart attack cost');
    expect([reply.text, reply.written, reply.more!.length]).toEqual([expect.stringMatching(/^I don't have a source that answers that/), undefined, 1]);
  });
  test('"tell me more" with nothing left says so instead of sounding lost', async () => {
    mockLibrary.mockResolvedValue({ asked: 'What is angina?', found: [page], written: { text: 'Angina is chest pain.', from: [0] } });
    await say('what is angina');
    mockLibrary.mockResolvedValue({ asked: 'more', found: [page], written: { unknown: true } });
    expect((await say('Tell me more')).text).toMatch(/all I can tell you from my sources/);
  });
  test('Maya can be called by name', async () => {
    mockLibrary.mockResolvedValue({ found: [page], written: null });
    await say('Maya, what is angina?');
    expect(mockLibrary).toHaveBeenLastCalledWith('what is angina?', undefined, expect.anything());
    expect((await say('Maya, I have chest pain right now')).urgent).toBe(true);
  });
  test('a long answer starts short, and the rest is one press away', async () => {
    const steps = ['One', 'Two', 'Three'].map((head) => ({ head, text: `${head} is said.` }));
    mockLibrary.mockResolvedValue({ asked: 'q', found: [page], written: { text: 'all', steps, from: [0] } });
    render(<Chat link={(href, label) => <a href={href}>{label}</a>} />);
    await say('what is angina');
    expect(screen.queryByText(/Three is said/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show the full answer' }));
    expect(screen.getByText(/Three is said/)).toBeInTheDocument();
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

test.each([['Hi, who are you?', 'whoareyou'], ['hello', 'hello'], ['Hi Maya!', 'hello'], ['who is Maya?', 'whoareyou'], ['thank you!', 'thanks']])('small talk: %s', async (q, reply) => {
  const said = await say(q);
  expect(said.chat).toBe('line');
  expect(TALK.talk.find((t) => t.id === reply)!.say).toContain(said.text);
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

describe('the chat page', () => {
  const page = { level: 1, kind: 'health page', title: 'Heart Surgery', published: '2026', licence: 'US public domain', link: 'https://medlineplus.gov/heartsurgery.html', heading: '', text: 'Surgeons can reach the heart in several ways. '.repeat(12).trim(), cites: [] };
  const talk = (spoken = true) => render(<Talk spoken={spoken} onSpoken={() => {}} link={(href, label) => <a href={href}>{label}</a>} />);
  test('"open the heart" opens the 3D heart instead of finding a page on surgery', async () => {
    heartStage.current = { ...stage, cases: false, opens: true };
    for (const q of ['open the heart', 'Can you open up the heart?']) expect([q, (await say(q)).lesson]).toEqual([q, 'blood-flow']);
    expect(stage.flow).toHaveBeenLastCalledWith(true);
    expect(mockLibrary).not.toHaveBeenCalled();
    await say('What is open heart surgery?');
    expect(mockLibrary).toHaveBeenCalledTimes(1);
  });
  test('a long passage is cut to its first sentences, with all of it one press away', async () => {
    mockLibrary.mockResolvedValue({ asked: 'q', found: [page], written: null });
    talk();
    await say('how do surgeons reach the heart');
    const said = document.querySelector('.tk-text')!.textContent!.trim();
    expect(said).toBe(opening(page.text));
    expect(said.length).toBeLessThan(320);
    expect(screen.getByText('Read all of it')).toBeInTheDocument();
    expect(screen.getByText(page.text)).toBeInTheDocument();
  });
  test('only the latest answer is open, and it says that an AI wrote it', async () => {
    mockLibrary.mockResolvedValue({ asked: 'What is angina?', found: [page], written: { text: 'Angina is chest pain.', from: [0] } });
    talk();
    await say('thank you');
    await say('what is angina');
    expect(screen.getByRole('log')).toHaveTextContent(/Angina is chest pain.*don't wait for me.*I wrote this with a small AI from MedlinePlus: Heart Surgery\. I can make mistakes/);
    expect(screen.getByRole('log')).not.toHaveTextContent('welcome');
    expect(screen.getByText('Earlier questions (1)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tell me more' }));
    await waitFor(() => expect(mockLibrary).toHaveBeenLastCalledWith('Tell me more', { question: 'What is angina?', answer: 'Angina is chest pain.' }, expect.anything()));
  });
  test('an emergency offers nothing but the advice to call for help', async () => {
    talk();
    await say('I have chest pain right now');
    expect(screen.getByRole('log')).toHaveTextContent(/call your local emergency number straight away/);
    expect(document.querySelector('.tk-actions')).toBeNull();
  });
});

describe('what he points out', () => {
  const bold = (text: string, q?: string) => { const on = boldWords(text, q); return text.split(' ').filter((_, i) => on[i]); };
  test('the key words of an answer are bold, once each and never most of it', () => {
    expect(bold('Blood from the right atrium goes to the lungs. The right atrium is thin.')).toEqual(['right', 'atrium', 'lungs.']);
    expect(bold('A normal heart rate is 60 to 100 beats per minute.')).toEqual(['heart', 'rate', '60', 'to', '100', 'beats', 'per', 'minute.']);
    expect(bold('Endocarditis is an infection.', 'what is endocarditis?')).toEqual(['Endocarditis']);
    expect(bold('That is how it works.', 'how does this work')).toEqual([]);
  });
  test('a part is explained in steps from its own facts, and one without facts is not explained', () => {
    for (const s of STRUCTURES) {
      const facts = factsOf(s);
      const told = partExplained(s.id);
      expect([s.id, !!told]).toEqual([s.id, !!facts]);
      if (facts) expect(told!.steps[0].text).toBe(facts.summary);
    }
    expect(partAsked('What does the left ventricle do?')).toBe('left-ventricle');
    for (const q of ['What is a pacemaker?', 'What is a heart attack?', 'What is left ventricle failure?']) expect([q, partAsked(q)]).toEqual([q, null]);
  });
  test('the background is explained on the chat page only', async () => {
    heartStage.current = { ...stage, opens: true };
    expect((await say('what is that background?')).text).toMatch(/only a color.*decoration/);
    expect((await say('What is the background of heart disease?')).text).not.toMatch(/decoration/);
    heartStage.current = stage;
    expect((await say('what is that background?')).text).not.toMatch(/decoration/);
  });
});

describe('the fact map', () => {
  const ids = new Set(STRUCTURES.map((s) => s.id));
  const things = FACTS.things as Record<string, { also: string[]; see?: string }>;
  test('every link joins two known things, has a source with a name, and quotes it', () => {
    expect(FACTS.facts.flatMap((g) => Object.keys(g.to)).length).toBeGreaterThan(400);
    for (const g of FACTS.facts) {
      expect([g.from, g.link, g.page in FACTS.pages]).toEqual([g.from, expect.stringMatching(/^(sign|test|treat|cause|risk|leads|where|prevent)$/), true]);
      for (const [id, said] of Object.entries(g.to)) expect([g.from, id, id in things, said.length > 1, id === g.from]).toEqual([g.from, id, true, true, false]);
    }
    const names = Object.values(things).flatMap((t) => t.also);
    expect(names.length).toBe(new Set(names).size);
    for (const { see } of Object.values(things)) {
      const view = sceneOf(see ?? '');
      expect([see, !view?.part || ids.has(view.part)]).toEqual([see, true]);
    }
  });
  test.each([
    ['What are the symptoms of mitral valve prolapse?', /^Signs of mitral valve prolapse can be:.*shortness of breath/],
    ['what are the symptms of endocarditus', /^Signs of endocarditis can be: fever/],
    ['Which heart problems can cause fever?', /endocarditis and pericarditis\. .*Only a doctor can find that out/],
    ['What does a D-dimer test look for?', /check for: blood clots, deep vein thrombosis/],
    ['What happens if endocarditis is not treated?', /can lead to: heart valve disease, heart failure/],
    ['Can diabetes cause a stroke?', /^A stroke: this is among the problems that diabetes can lead to/],
    ['How is a stroke treated?', /not for one caused by bleeding.*for a doctor to decide/],
  ])('%s', async (question, reply) => {
    const said = await say(question);
    expect([said.facts, said.text, said.sources!.length > 0]).toEqual([true, expect.stringMatching(reply), true]);
    expect(mockLibrary).not.toHaveBeenCalled();
  });
  test('it says nothing when a word it does not know may change the question, and never denies a link', () => {
    for (const q of ['What are the signs of a heart defect in dogs?', 'How many people have atrial fibrillation?', 'How is high blood pressure diagnosed in children?', 'What dose of blood thinners treats AFib?', 'Does heart failure not cause swelling?', 'Can a stroke cause diabetes?', 'Is it safe to fly with a blood clot?', 'What are the causes of cancer?', 'What is the difference between angina and a heart attack?', 'How do doctors treat swelling?']) expect([q, factsFor(q)]).toEqual([q, null]);
  });
  test('a taught question keeps its lesson, and an emergency or an own illness never gets a list', async () => {
    expect((await say('What is a heart attack?')).lesson).toBe('heart-attack');
    for (const [q, reply] of [['I have chest pain, what are the signs of a heart attack?', /911|emergency/], ['Do I have heart failure? My legs have swelling', /can't answer that about you/], ['What treatment do I need for my heart failure?', /can't answer that about you/]] as const) {
      const said = await say(q);
      expect([q, said.facts, said.text]).toEqual([q, undefined, expect.stringMatching(reply)]);
    }
  });
  test('questions asked at the same time never mix, and an answer cannot be changed by the next one', async () => {
    const asked = ['What are the symptoms of mitral valve prolapse?', 'Which heart problems can cause fever?', 'What does a D-dimer test look for?', 'What happens if endocarditis is not treated?', 'Can diabetes cause a stroke?', 'How is a stroke treated?', 'What are the signs of heart failure?', 'How is pericarditis treated?'];
    const alone = new Map(asked.map((q) => [q, JSON.stringify(factsFor(q))]));
    const together = await Promise.all(
      Array.from({ length: 400 }, async (_, i) => {
        const q = asked[i % asked.length];
        await new Promise((done) => setTimeout(done, (i * 7) % 5));
        const said = factsFor(q);
        const text = JSON.stringify(said);
        await new Promise((done) => setTimeout(done, (i * 3) % 5));
        const kept = JSON.stringify(said) === text; // others were answered meanwhile
        if (said) said.steps[0].text = 'changed by somebody else';
        return [q, text === alone.get(q), kept];
      }),
    );
    expect(together.filter(([, right, kept]) => !right || !kept)).toEqual([]);
    expect(new Set(alone.values()).size).toBe(asked.length);
  });
  test('cardiac arrest is for whoever is nearby, not left to a doctor', () => {
    expect(factsFor('What is the treatment for cardiac arrest?')!.text).toMatch(/call for emergency help, start CPR/);
    expect(factsFor('What is the treatment for cardiac arrest?')!.text).not.toMatch(/doctor to decide/);
  });
  test('the chat page says that no doctor has checked it, and names every page', async () => {
    const reply = await say('Which heart problems can cause fever?');
    render(<Talk spoken onSpoken={() => {}} link={() => null} />);
    expect(screen.getByText(/no doctor has checked this yet/)).toBeInTheDocument();
    for (const { title } of reply.sources!) expect(screen.getByRole('link', { name: title })).toBeInTheDocument();
  });
});

describe('lessons in steps', () => {
  const ids = new Set(STRUCTURES.map((s) => s.id));
  test('every lesson has at least four steps, and every step a view this heart can show', () => {
    expect(LESSONS.lessons.length).toBeGreaterThan(50);
    expect(LESSONS.lessons.flatMap((l) => l.ask).length).toBeGreaterThan(500);
    for (const l of LESSONS.lessons) {
      expect([l.id, l.steps.length >= 4, l.from.every((u) => u in LESSONS.sources)]).toEqual([l.id, true, true]);
      for (const s of l.steps) {
        const view = sceneOf(s.see);
        if (!view) continue;
        expect([l.id, s.see, !view.part || ids.has(view.part), !view.wall || ['inferior', 'front_septal', 'lateral'].includes(view.wall)]).toEqual([l.id, s.see, true, true]);
        if (view.block) expect(view.note).toMatch(/example/i);
      }
    }
    expect([GROUPS.arteries.length > 5, GROUPS.spark.length > 5]).toEqual([true, true]);
  });
  test('a question gets its lesson without the library too, one step open at a time', async () => {
    const reply = await say('What is a heart attack?');
    expect([reply.lesson, reply.steps!.length]).toEqual(['heart-attack', 5]);
    const onStep = jest.fn();
    render(<Talk spoken onSpoken={() => {}} link={() => null} teaching={{ at: 2, playing: true, rest: null, onSaid: () => {}, onStep, onPlay: () => {} }} />);
    expect(document.querySelectorAll('.tk-steps li')).toHaveLength(5);
    expect(document.querySelectorAll('.tk-text')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /Plaque builds up/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(onStep.mock.calls).toEqual([[1], [3]]);
    expect(screen.getByRole('log')).toHaveTextContent(/don't wait for me.*no doctor has checked this yet/);
  });
  test('the lesson the library names is used, and remembered for "tell me more"', async () => {
    mockLibrary.mockResolvedValue({ asked: 'why do hearts skip', lesson: 'arrhythmia', found: [], written: null });
    expect((await say('why do hearts skip')).lesson).toBe('arrhythmia');
    await say('tell me more');
    expect(mockLibrary).toHaveBeenLastCalledWith('tell me more', expect.objectContaining({ lesson: 'arrhythmia' }), expect.anything());
  });
  test('what is good for anyone is explained as general; a medicine or an own illness is not', async () => {
    const reply = await say('How do I prevent a heart attack?');
    expect([reply.lesson, reply.note]).toEqual(['prevention', expect.stringMatching(/not advice about you/)]);
    for (const q of ['How do I treat my heart disease?', 'How much aspirin should I take to prevent a heart attack?', 'Do I have a blocked artery?', 'How can I lower my dose?', 'Can I drink coffee?', 'should i stop smoking weed before surgery']) expect([q, (await say(q)).text]).toEqual([q, expect.stringMatching(/can't answer that about you/)]);
  });
  test('a quoted page is told in at most four steps, in its own words', () => {
    const text = 'One thing is here. Another thing is there. A third thing follows. A fourth thing ends it. A fifth is left over.';
    const steps = stepsOf(text, 'what is a heart valve');
    expect(steps.length).toBeLessThanOrEqual(4);
    expect(steps.map((s) => s.text).join(' ')).toBe(text);
    expect(steps[0].see).not.toBe('');
  });
});

describe('the heart on the chat page', () => {
  const about = (q: string) => placeOf(q, STRUCTURES);
  test('turns to the part a sentence names, or the one its topic is about', () => {
    expect(about('What does the left ventricle do?')).toBe('open:left-ventricle flow');
    expect(about('What is a heart attack?')).toBe('p:left-anterior-descending-artery cor');
    expect(about('What does an ECG show?')).toBe('spark:sa-node');
    expect(about('How does blood flow through the heart?')).toBe('open flow');
  });
  test('stays away for the project and for a sentence about nothing in the heart', () => {
    for (const q of ['How accurate is the ECG model?', 'Can this website replace a doctor?', 'tell me more']) expect([q, about(q)]).toEqual([q, null]);
  });
  test('every named valve is a part of this heart that a view can show', () => {
    for (const valve of ['mitral', 'tricuspid', 'aortic', 'pulmonary']) {
      const u = understand(`show the ${valve} valve`, STRUCTURES);
      const id = u.kind === 'action' && u.command.do === 'part' ? u.command.id : '';
      expect([valve, STRUCTURES.some((s) => s.id === id), !!viewOf(id)]).toEqual([valve, true, true]);
    }
  });
  test('the turning angles were measured on this model, for every outer part', () => {
    expect(TURNS.model).toBe(MANIFEST.asset.sha256);
    const outer = STRUCTURES.filter((s) => !isInner(s) && !['pericardium', 'conduction'].includes(s.category)).map((s) => s.id);
    expect(outer.filter((id) => !(id in TURNS.turns))).toEqual([]);
  });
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
