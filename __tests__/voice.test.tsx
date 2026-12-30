/** The character's voice: every lesson has its recording, and nothing is sent anywhere on the public site (no local library, as here). */
import React from 'react';
import { createHash, webcrypto } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { TextEncoder as Encoder } from 'node:util';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import LESSONS from '../src/content/lessons.json';
import LINES from '../src/content/assistant-lines.json';
import TALK from '../src/content/talk.json';

const mockListen = jest.fn();
jest.mock('../src/lib/library', () => ({ askLibrary: async () => null, libraryStatus: async () => null }));
jest.mock('../src/lib/voice', () => ({ ...jest.requireActual('../src/lib/voice'), listen: () => mockListen() }));
import * as voice from '../src/lib/voice';
import { Talk } from '../src/features/heart-chat/Talk';
import { forget, getChat, isRecorded } from '../src/features/heart-chat/store';

const nameOf = (text: string) => `${createHash('sha256').update(text).digest('hex').slice(0, 16)}.mp3`;
const step = LESSONS.lessons[0].steps[0].text;
const made: { src: string; pause: jest.Mock; play: jest.Mock; duration: number; onplaying?(): void; onended?(): void }[] = [];
beforeAll(() => {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
  Object.assign(globalThis, { TextEncoder: Encoder });
  globalThis.fetch = jest.fn();
  Object.assign(globalThis, {
    Audio: function (src: string) {
      const audio = { src, duration: 9, pause: jest.fn(), play: jest.fn(async () => {}) };
      made.push(audio);
      return audio;
    },
  });
});
beforeEach(() => {
  made.length = 0;
  act(() => {
    voice.setLoud(true);
    forget();
  });
});

test('every step of every lesson, and every fixed line, has a recording of exactly those words', () => {
  const recorded = new Set(readdirSync('public/heart-assistant/voice'));
  const wanted = [...LESSONS.lessons.flatMap((l) => l.steps.map((s) => s.text)), ...Object.values(LINES), ...TALK.talk.flatMap((t) => t.say)];
  expect(wanted.filter((t) => !recorded.has(nameOf(t)))).toEqual([]);
  expect(recorded.size).toBe(new Set(wanted.map(nameOf)).size);
});
test('a lesson plays its recording, can be held and goes on, and says when it is over', async () => {
  await voice.say(step, true);
  expect(made[0].src).toBe(`/heart-assistant/voice/${nameOf(step)}`);
  made[0].onplaying!();
  expect(voice.getVoice()).toMatchObject({ text: step, phase: 'playing', seconds: 9 });
  voice.hold();
  expect([voice.getVoice().phase, made[0].pause.mock.calls.length]).toEqual(['paused', 1]);
  voice.goOn();
  expect(made[0].play).toHaveBeenCalledTimes(2);
  made[0].onended!();
  expect(voice.getVoice().phase).toBe('done');
});
test('a new text silences the one before', async () => {
  await voice.say(step, true);
  await voice.say(LINES.emergency, true);
  expect(made[0].pause).toHaveBeenCalled();
  made[0].onended!(); // too late: it is no longer his turn
  expect(voice.getVoice()).toMatchObject({ text: LINES.emergency, phase: 'loading' });
});
test('a sound that takes too long is not waited for', async () => {
  jest.useFakeTimers();
  const digest = jest.spyOn(webcrypto.subtle, 'digest').mockReturnValue(new Promise(() => {}));
  const saying = voice.say('A slow one.', true);
  expect(voice.getVoice().phase).toBe('loading');
  await jest.advanceTimersByTimeAsync(8000);
  await saying;
  expect([voice.getVoice().phase, made.length]).toEqual(['off', 0]);
  digest.mockRestore();
  jest.useRealTimers();
});
test('held before his sound is there, he waits until he may go on', async () => {
  const saying = voice.say(step, true);
  voice.hold();
  await saying;
  expect([voice.getVoice().phase, made.length, made[0].play.mock.calls.length]).toEqual(['paused', 1, 0]);
  voice.goOn();
  expect(made[0].play).toHaveBeenCalledTimes(1);
});
test('switched off, he says nothing', async () => {
  voice.setLoud(false);
  await voice.say(step, true);
  expect(made).toHaveLength(0);
});
test('without the library on this computer nothing is sent: other answers stay silent and no one listens', async () => {
  await voice.say('Something nobody recorded.', false);
  expect([voice.getVoice().phase, made.length]).toEqual(['off', 0]);
  expect(await jest.requireActual<typeof voice>('../src/lib/voice').listen()).toBe('');
  expect(globalThis.fetch).not.toHaveBeenCalled();
  render(<Talk spoken onSpoken={() => {}} link={() => null} />);
  expect(screen.queryByRole('button', { name: 'Ask with your voice' })).toBeNull();
});
test('a spoken question is shown, then asked; an emergency said aloud is still an emergency', async () => {
  mockListen.mockResolvedValueOnce('I have chest pain right now.');
  render(<Talk spoken hears onSpoken={() => {}} link={() => null} />);
  fireEvent.click(screen.getByRole('button', { name: 'Ask with your voice' }));
  await waitFor(() => expect(screen.getByLabelText('Your question')).toHaveValue('I have chest pain right now.'));
  await waitFor(() => expect(getChat().messages.at(-1)).toMatchObject({ urgent: true, text: LINES.emergency }), { timeout: 2500 });
  expect(isRecorded(getChat().messages.at(-1)!)).toBe(true);
  mockListen.mockRejectedValueOnce(new Error('NotAllowedError'));
  fireEvent.click(screen.getByRole('button', { name: 'Ask with your voice' }));
  expect(await screen.findByText(/Allow the microphone for this page/)).toBeInTheDocument();
});

test('free talk is made sentence by sentence: she starts after the first, and the words wait for her', async () => {
  const asked: string[] = [];
  let live!: typeof voice;
  const was = process.env.LIBRARY_ON;
  process.env.LIBRARY_ON = '1';
  jest.isolateModules(() => {
    live = jest.requireActual('../src/lib/voice');
  });
  process.env.LIBRARY_ON = was;
  URL.createObjectURL = () => `blob:${asked.length}`;
  (globalThis.fetch as jest.Mock).mockImplementation(async (_: string, o: { body: string }) => {
    asked.push(JSON.parse(o.body).text);
    return { ok: true, blob: async () => ({}) };
  });
  const saying = live.say('Long days happen. It was 3.5 hours too long, Dr. Who. How are you now?', false, undefined, 'calm');
  expect(live.getVoice()).toMatchObject({ phase: 'loading', late: false });
  await saying;
  expect(asked).toEqual(['Long days happen.', 'It was 3.5 hours too long, Dr. Who.']); // one ahead, no more
  expect(made).toHaveLength(1);
  made[0].onplaying!();
  expect(live.getVoice().seconds).toBeGreaterThan(9); // the whole reply, not the first sentence only
  made[0].onended!();
  live.hold(); // held in the breath between two sentences
  await new Promise((r) => setTimeout(r, 700));
  expect(made).toHaveLength(1);
  live.goOn();
  await new Promise((r) => setTimeout(r, 20));
  expect(made).toHaveLength(2);
  expect(asked[2]).toBe('How are you now?');
  live.hush();
  (globalThis.fetch as jest.Mock).mockReset();
});
