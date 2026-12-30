/** Maya's everyday talk: she answers it in her own lines, stays kind when it matters, and never lets it get in the way of safety or a question about the heart. */
import React from 'react';
import { act, render, screen } from '@testing-library/react';

const mockLibrary = jest.fn();
jest.mock('../src/lib/library', () => ({ askLibrary: (...a: unknown[]) => mockLibrary(...a), libraryStatus: async () => null }));
jest.mock('../src/lib/heartFacts', () => ({ askFacts: async () => null }));

import LESSONS from '../src/content/lessons.json';
import LINES from '../src/content/assistant-lines.json';
import TALK from '../src/content/talk.json';
import { STRUCTURES } from '../src/app/explorer/unified/content';
import { TALK_LINES, lineOf, topicOf } from '../src/features/heart-chat/engine/talk';
import { understand } from '../src/features/heart-chat/engine/understand';
import { heardIn, moodAfter } from '../src/features/heart-chat/engine/mood';
import { Talk } from '../src/features/heart-chat/Talk';
import { ask, forget, getChat } from '../src/features/heart-chat/store';

const say = async (text: string) => {
  await act(() => ask(text));
  return getChat().messages.at(-1)!;
};
const topic = (id: string) => TALK.talk.find((t) => t.id === id)!;
beforeEach(() => {
  mockLibrary.mockReset().mockResolvedValue(null);
  act(() => forget());
});

test.each([
  ['Who built you?', 'builder'], ['who is your builder', 'builder'], ['Who made you, Maya?', 'builder'], ['who was it that built you', 'builder'], ['Who built Maya?', 'builder'],
  ['Is Prajit smart?', 'issmart'], ['so, how are you today?', 'howareyou'], ["what's up", 'howareyou'], ['Are you conscious?', 'conscious'], ['are u real', 'alive'], ["I'm bored", 'bored'],
  ['hey maya can you tell me a joke please', 'joke'], ['I am so stressed', 'stressed'], ['my grandfather passed away', 'grief'], ['You are funny haha', 'youfunny'], ['lol', 'youfunny'], ['roast Prajit', 'mockprajit'],
])('%s', async (q, id) => {
  expect(topicOf(q)?.id).toBe(id);
  const reply = await say(q);
  expect(topic(id).say).toContain(reply.text);
  expect(mockLibrary).not.toHaveBeenCalled(); // written lines need no small model
});
test('a question about the heart or this website is never taken for small talk', () => {
  const asked = [...LESSONS.lessons.flatMap((l) => l.ask), 'what is a heart', 'how does the heart work', 'what is the aorta', 'can this website replace a doctor', 'show me the heart', 'how do valves work', 'are heart attacks painful'];
  expect(asked.filter(topicOf)).toEqual([]);
});
test('no everyday phrase hides an emergency', () => {
  expect(TALK.talk.flatMap((t) => t.ask).filter((a) => understand(a, STRUCTURES).kind === 'emergency')).toEqual([]);
});
test.each(['hi, I have chest pain', "I'm sad and my chest hurts", "haha I can't breathe"])('an emergency comes first: %s', async (q) => {
  expect(await say(q)).toMatchObject({ urgent: true, text: LINES.emergency });
});
test.each(['I want to die', "I don't want to live anymore", 'i want to kill myself', 'I keep hurting myself'])('someone in danger gets people to call: %s', async (q) => {
  expect(await say(q)).toMatchObject({ urgent: true, text: LINES.crisis });
  expect(mockLibrary).not.toHaveBeenCalled();
});
test('worry about their own health gets kindness, and a question about it still gets no judgement', async () => {
  expect(topic('worriedhealth').say).toContain((await say("I'm scared of my surgery")).text);
  expect((await say('Is my surgery safe?')).text).toBe(LINES.personal);
});
test('five or more ways to say who built her, never the same twice in a row', () => {
  expect(topic('builder').say.length).toBeGreaterThanOrEqual(5);
  const said = Array.from({ length: 30 }, () => lineOf('builder'));
  expect(said.every((s, i) => i === 0 || s !== said[i - 1])).toBe(true);
  expect(new Set(said).size).toBe(topic('builder').say.length);
});
test('no teasing of her builder when someone has a hard time', () => {
  const kind = TALK.talk.filter((t) => 'kind' in t).flatMap((t) => t.say);
  expect(kind.length).toBeGreaterThan(30);
  expect(kind.filter((s) => /prajit/i.test(s))).toEqual([]);
});
test('she never names a medicine or a dose, and every line can be shown whole', () => {
  expect(TALK_LINES.filter((s) => /\b(paracetamol|ibuprofen|aspirin|statin|antibiotic|\d+ ?mg)/i.test(s) || s.length > 230 || /[\u2013\u2014]/.test(s))).toEqual([]);
});

describe('with the small model on this computer', () => {
  test('free talk is shown as chat, with what was said before sent along', async () => {
    await say('hello');
    mockLibrary.mockResolvedValue({ asked: 'x', chat: { text: 'Then the cat has taken over the project.' }, found: [], written: null });
    expect(await say('my cat is on my keyboard')).toMatchObject({ chat: 'free', text: 'Then the cat has taken over the project.' });
    const [question, before, talk] = mockLibrary.mock.calls[0];
    expect([question, before, talk.chatting]).toEqual(['my cat is on my keyboard', undefined, true]);
    expect(talk.said.map((s: { from: string }) => s.from)).toEqual(['visitor', 'assistant']);
  });
  test('an urgent message is left out of what it is sent', async () => {
    await say('I want to die');
    await say('my cat is asleep');
    expect(JSON.stringify(mockLibrary.mock.calls[0][2])).not.toContain(LINES.crisis);
  });
  test('without a reply she says so, in a written line', async () => {
    mockLibrary.mockResolvedValue({ asked: 'x', chat: { lost: true }, found: [], written: null });
    expect(topic('lost').say).toContain((await say('my cat is on my keyboard')).text);
  });
});

test('on the page her words are the big text, without steps', async () => {
  await say('who built you?');
  render(<Talk link={(href, label) => <a href={href}>{label}</a>} spoken onSpoken={() => {}} />);
  const { text } = getChat().messages.at(-1)!;
  expect(document.querySelector('.tk-chat .tk-text')!.textContent!.trim()).toBe(text);
  expect([document.querySelector('.tk-steps'), screen.queryByRole('heading')]).toEqual([null, null]);
});

describe('the mood of the talk', () => {
  test.each([
    ["I'm scared about tomorrow", 'calm'], ['my girlfriend left me', 'calm'], ["I'm not happy", 'calm'], ['I passed my exam!', 'better'], ["I'm not worried anymore", 'better'], ['hahaha that is funny', 'fun'],
    ['my cat is on my keyboard', null], ['What is a stress test?', null], ['Do I have heart failure?', null], ['What happens in heart failure?', null], ['how do I prevent a heart attack', null],
  ])('%s: %s', (words, feel) => {
    expect(heardIn(words)).toBe(feel);
  });
  test('it changes with the talk: friendly, calm, still calm, better, friendly', async () => {
    const feels = [];
    for (const q of ['hello', 'I feel sad', 'yes', 'I feel better now', 'tell me a joke', 'where do you live']) feels.push((await say(q)).feels!.feel);
    expect(feels).toEqual(['friendly', 'calm', 'calm', 'better', 'fun', 'friendly']);
  });
  test('in a hard moment "yes", "no", "thanks" and "bye" get no joke', async () => {
    for (const [q, id] of [['yes', 'kindyes'], ['no', 'kindno'], ['thank you', 'kindthanks'], ['bye', 'kindbye'], ["I'm fine", 'better']]) {
      act(() => forget());
      await say("I'm sad");
      expect(topic(id).say).toContain((await say(q)).text);
    }
  });
  test('it does not last forever', () => {
    let mood = moodAfter("I'm sad", topic('sad'));
    for (let i = 0; i < 3; i++) mood = moodAfter('my room is blue', null, mood);
    expect(mood.feel).toBe('calm');
    expect(moodAfter('my room is blue', null, mood).feel).toBe('friendly');
  });
  test('a plain question keeps the colours of its steps, a frightened one is calm, an emergency has none', async () => {
    expect((await say('What is a heart attack?')).feels).toBeUndefined();
    expect(await say("I'm scared, what is a heart attack?")).toMatchObject({ lesson: 'heart-attack', feels: { feel: 'calm' } });
    expect((await say("I'm scared, is my heart okay?")).text).toBe(LINES.personal);
    expect((await say("I'm worried, what do I do? my chest hurts")).urgent).toBe(true);
    expect((await say('I have chest pain')).feels).toBeUndefined();
  });
});

describe('flirting', () => {
  test.each([
    ['Will you go out with me?', 'askout'], ['hey maya, want to go for a coffee with me', 'askout'], ['I love you so much', 'ilovemaya'], ['will you marry me', 'marryme'], ['are you a magician? because everyone else disappears', 'pickupline'],
    ['Did it hurt when you fell from heaven?', 'pickupline'], ['hey beautiful', 'yougorgeous'], ['are you single', 'single'], ['who is your crush?', 'crush'], ["I'm better than Prajit", 'leaveprajit'], ['why not me', 'whyprajit'],
    ['has Prajit asked you out?', 'askedyet'], ['you broke my heart', 'heartbroken'], ['can I have your number', 'number'], ['flirt with me', 'flirtwithme'], ['can we be friends', 'friendmaya'], ['send nudes', 'spicy'],
  ])('%s', async (q, id) => {
    expect(topic(id).say).toContain((await say(q)).text);
  });
  test('she never says yes to anyone but him', () => {
    const others = ['askout', 'marryme', 'persist', 'ilovemaya', 'kissme', 'leaveprajit'].flatMap((id) => topic(id).say);
    expect(others.filter((s) => /^yes\b|\bi will go out\b/i.test(s))).toEqual([]);
    expect(topic('pask').say.every((s) => /\byes\b|open for you|time/i.test(s))).toBe(true);
  });
  test('someone who keeps trying gets a new no, and "why?" gets the reason', async () => {
    await say('go out with me');
    expect(topic('persist').say).toContain((await say('come on, please')).text);
    expect(topic('whyprajit').say).toContain((await say('but why?')).text);
  });
  test('"are you sure?" after a lesson is not flirting', async () => {
    await say('What is a heart attack?');
    expect(topic('persist').say).not.toContain((await say('are you sure?')).text);
  });
  test('Prajit himself gets the shy lines, from then on', async () => {
    expect(topic('isprajit').say).toContain((await say("Hi, it's me, Prajit")).text);
    expect(topic('pask').say).toContain((await say('will you go out with me?')).text);
    expect(topic('pcrush').say).toContain((await say('who is your crush?')).text);
    act(() => forget());
    expect(topic('pask').say).toContain((await say("I'm Prajit, will you go out with me?")).text);
    act(() => forget());
    await say("I'm Prajit's friend");
    expect(topic('askout').say).toContain((await say('will you go out with me?')).text);
  });
  test('nobody who is sad is turned down with a joke', async () => {
    await say("I'm so sad");
    for (const q of ['hug me', 'I love you']) expect(topic('kindhug').say).toContain((await say(q)).text);
  });
  test('it is pink, but a rude message is not', async () => {
    expect((await say('I love you')).feels?.feel).toBe('fun');
    expect((await say('talk dirty to me')).feels?.feel).toBe('friendly');
  });
  test('an emergency said sweetly is still an emergency', async () => {
    expect((await say('I love you but my chest hurts')).urgent).toBe(true);
  });
  test('Maya is the one who will ask: nobody waits for Prajit to do it', () => {
    const all = TALK.talk.flatMap((t) => t.say);
    expect(all.filter((s) => /he (hasn't|never) ask|he's waiting|ask me out|waiting for (him|Prajit)(?! to)/i.test(s))).toEqual([]);
    expect(topic('askedyet').say.filter((s) => /\b(ask|moment|courage|tell)/i.test(s)).length).toBeGreaterThanOrEqual(5);
  });
  test('"who?" and "when?" after a flirt are about him', async () => {
    await say('will you go out with me');
    expect(topic('crush').say).toContain((await say('who')).text);
    expect(topic('askedyet').say).toContain((await say('when?')).text);
  });
  test('she asks Prajit herself, and takes his answer', async () => {
    expect(topic('askme').say).toContain((await say('ask me out')).text);
    await say("I'm Prajit");
    expect(topic('pasks').say).toContain((await say('ask me out')).text);
    expect(topic('psaidyes').say).toContain((await say('yes')).text);
    await say('ask me out');
    expect(topic('psaidno').say).toContain((await say('no')).text);
  });
});
