/** Basic medical science beside the heart: blood, lungs, brain, kidneys, diabetes and fever. It explains, and never judges one person or gives a dose. */
import { act } from '@testing-library/react';

const mockLibrary = jest.fn();
const mockFacts = jest.fn();
jest.mock('../src/lib/heartFacts', () => ({ askFacts: (...a: unknown[]) => mockFacts(...a) }));
jest.mock('../src/lib/library', () => ({ askLibrary: (...a: unknown[]) => mockLibrary(...a), libraryStatus: async () => null }));

import LESSONS from '../src/content/lessons.json';
import { ask, forget, getChat } from '../src/features/heart-chat/store';

const BODY = LESSONS.lessons.slice(LESSONS.lessons.findIndex((l) => l.id === 'blood'));
const say = async (text: string) => {
  act(() => forget());
  await act(() => ask(text));
  return getChat().messages.at(-1)!;
};
beforeEach(() => {
  mockLibrary.mockResolvedValue(null); // the public site
  mockFacts.mockResolvedValue(null);
});

test('each lesson comes from MedlinePlus and names no dose', () => {
  expect(BODY.length).toBe(27);
  for (const l of BODY) {
    for (const url of l.from) expect(url).toMatch(/^https:\/\/medlineplus\.gov\/\w+\.html$/);
    for (const s of l.steps) expect([l.id, /\d ?(mg|ml|mcg)\b|aspirin|ibuprofen|acetaminophen|paracetamol/i.test(s.text)]).toEqual([l.id, false]);
  }
});
test('no two lessons claim the same question', () => {
  const asked = LESSONS.lessons.flatMap((l) => l.ask);
  expect(asked.filter((a, i) => asked.indexOf(a) !== i)).toEqual([]);
});
test('every taught question gets its lesson on the public site, not a refusal, an emergency or small talk', async () => {
  for (const l of BODY) for (const q of l.ask) expect([q, (await say(q)).lesson]).toEqual([q, l.id]);
});
test.each([
  'Do I have diabetes?', 'Could I have asthma?', 'My blood sugar is 250, what does that mean', 'My son has a fever of 39', 'my daughter has a rash and a temperature',
  'Is my hemoglobin of 9 bad?', 'What medicine should I take for my fever?', 'How much insulin should I take?', 'Can I take antibiotics for my cold?', 'Do I have a concussion?', 'What dose of paracetamol for a child?', 'How many units of insulin for a reading of 250',
])('%s is about one person, so it is left to a doctor', async (q) => {
  expect((await say(q)).text).toMatch(/can't answer that about you/);
});
test.each(['My son is having a seizure', 'my father is choking', "she won't wake up", "the bleeding won't stop", 'my friend took too many pills', 'he is coughing up blood', "I can't breathe"])('%s is an emergency', async (q) => {
  const reply = await say(q);
  expect([reply.urgent, reply.text]).toEqual([true, expect.stringMatching(/emergency number/)]);
});
test.each(['What is a seizure?', 'When is a seizure an emergency?', 'How does bleeding stop?', 'What happens if blood sugar is too low?'])('%s is only a question', async (q) => {
  const reply = await say(q);
  expect([reply.urgent, !!reply.lesson]).toEqual([undefined, true]);
});
test('what to do about something common is told in general, and says so', async () => {
  const reply = await say('What should I do if I have a fever?');
  expect([reply.lesson, reply.note]).toEqual(['fever', expect.stringMatching(/not advice about you/)]);
});
test('a sign that has many causes is never told as if it came from the heart alone', async () => {
  const sign = (what: string) => ({ steps: [{ head: 'A sign of', text: `${what} can be a sign of: endocarditis; pericarditis. Only a doctor can find that out.`, see: '' }], sources: [] });
  mockFacts.mockResolvedValue(sign('Fever'));
  expect((await say('What can cause a fever?')).lesson).toBe('fever');
  expect((await say('Which heart problems can cause fever?')).text).toMatch(/^Fever can be a sign of/);
  mockFacts.mockResolvedValue(sign('A cough'));
  expect((await say('What makes people cough?')).text).toMatch(/^Among heart problems, a cough can be a sign of/);
});
