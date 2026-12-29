/**
 * Your Pulse: the reader finds a pulse only when there is one, a reading starts again in the dark or after movement, and
 * the camera is closed whenever it is not needed.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { lookAt, troubleWith, type Look } from '../src/lib/pulse/look';
import { readPulse, SECONDS, type Sample } from '../src/lib/pulse/read';
import type { Pulse } from '../src/lib/pulse/camera';

jest.mock('next/font/local', () => ({ __esModule: true, default: () => ({ variable: 'font' }) }));
jest.mock('next/dynamic', () => ({
  __esModule: true,
  default: () => {
    const Heart = ({ bpm }: { bpm: number | null }) => <div data-testid="heart">{bpm ?? 'rest'}</div>;
    return Heart;
  },
}));
import { PulseReader } from '../src/app/pulse/PulseReader';

let seed = 1;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const noise = (size: number) => (random() + random() + random() - 1.5) * size;
/** A forehead at 30 pictures a second; `beat` is the share of its colour that a heartbeat changes. */
const skin = (bpm: number, beat: number, { fps = 30, seconds = SECONDS + 0.1, light = 0 } = {}): Sample[] =>
  Array.from({ length: Math.floor(seconds * fps) }, (_, i) => {
    const t = i / fps;
    const p = beat * Math.sin((2 * Math.PI * bpm * t) / 60);
    const lamp = 1 + light * Math.sin((2 * Math.PI * 100 * t) / 60);
    return { t, skin: [150 * (1 - 0.33 * p) * lamp + noise(0.1), 100 * (1 - 0.77 * p) * lamp + noise(0.1), 80 * (1 - 0.53 * p) * lamp + noise(0.1)] };
  });

describe('reading the pulse', () => {
  beforeEach(() => void (seed = 1));
  it.each([55, 72, 120, 165])('finds %d beats a minute', (bpm) => {
    expect(Math.abs(readPulse(skin(bpm, 0.005))! - bpm)).toBeLessThanOrEqual(2);
  });
  it('is not misled by light that grows and fades evenly', () => {
    expect(Math.abs(readPulse(skin(72, 0.005, { light: 0.02 }))! - 72)).toBeLessThanOrEqual(2);
  });
  it('gives no number without a pulse, or from too little', () => {
    for (let i = 0; i < 10; i++) expect(readPulse(skin(72, 0))).toBeNull();
    expect(readPulse(skin(72, 0.005, { seconds: 10 }))).toBeNull();
    expect(readPulse(skin(72, 0.005, { fps: 8 }))).toBeNull();
    expect(readPulse([])).toBeNull();
    const gap = skin(72, 0.005);
    gap.splice(200, 40);
    expect(readPulse(gap)).toBeNull();
  });
  it('gives no number when the pulse changes on the way', () => {
    const half = SECONDS / 2;
    expect(readPulse([...skin(60, 0.005).filter((s) => s.t < half), ...skin(110, 0.005).filter((s) => s.t >= half)])).toBeNull();
  });
});

describe('looking at a picture', () => {
  const SIDE = 100;
  const picture = (room: number, face: number, shift = 0) => {
    const p = new Uint8ClampedArray(SIDE * SIDE * 4);
    for (let i = 0; i < SIDE * SIDE; i++) p.fill(((i % SIDE) - 50 - shift) ** 2 / 23 ** 2 + (Math.floor(i / SIDE) - 50) ** 2 / 34 ** 2 < 1 ? face : room, i * 4, i * 4 + 3);
    return p;
  };
  const look = (t: number, ...of: Parameters<typeof picture>): Look => lookAt(picture(...of), SIDE, t);

  it('measures the forehead and the wall apart', () => {
    const { skin: s, behind } = look(0, 180, 90);
    expect(s).toEqual([90, 90, 90]);
    expect(behind).toEqual([180, 180, 180]);
  });
  it('calls a dark room dark, but not dark skin', () => {
    expect(troubleWith(look(0, 20, 12), [])).toBe('dark');
    expect(troubleWith(look(0, 160, 35), [])).toBeNull();
    expect(troubleWith(look(0, 160, 254), [])).toBe('bright');
  });
  it('notices movement, and nothing when the person sits still', () => {
    const before = [look(0, 170, 90), look(0.3, 170, 90)];
    expect(troubleWith(look(1, 170, 91), before)).toBeNull();
    expect(troubleWith(look(1, 170, 90, 12), before)).toBe('moved');
  });
});

describe('the page', () => {
  const closed = jest.fn();
  const track = { stop: closed, addEventListener: jest.fn() };
  const ask = jest.fn();
  const step = () => screen.getByRole('region', { name: 'Your pulse' }).getAttribute('data-step') as Pulse['step'];
  const start = async (name = 'Start camera') => act(async () => void fireEvent.click(screen.getByRole('button', { name })));
  beforeEach(() => {
    closed.mockReset();
    ask.mockReset().mockResolvedValue({ getTracks: () => [track], getVideoTracks: () => [track] });
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: ask } });
    HTMLMediaElement.prototype.play = jest.fn(async () => {});
    HTMLCanvasElement.prototype.getContext = jest.fn(() => null) as never;
  });

  it('opens no camera until asked, and says what it is', () => {
    render(<PulseReader />);
    expect(ask).not.toHaveBeenCalled();
    expect(screen.getByText(/This is not a medical device/)).toBeTruthy();
    expect(screen.getByText(/Only the colour of your forehead, as numbers, goes to our server\. Nothing is saved/)).toBeTruthy();
    expect(screen.getByTestId('heart').textContent).toBe('rest');
  });
  it('asks for the picture only, never the sound, and closes the camera on Stop', async () => {
    render(<PulseReader />);
    await start();
    expect(ask.mock.calls[0][0].audio).toBe(false);
    expect(step()).toBe('ready');
    expect(closed).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(closed).toHaveBeenCalledTimes(1);
    expect(step()).toBe('idle');
  });
  it('closes the camera when the visitor leaves, also while the browser is still asking', async () => {
    const page = render(<PulseReader />);
    await start();
    page.unmount();
    expect(closed).toHaveBeenCalledTimes(1);
    let allow!: (stream: unknown) => void;
    ask.mockReturnValue(new Promise((done) => (allow = done)));
    const second = render(<PulseReader />);
    await start();
    second.unmount();
    await act(async () => allow({ getTracks: () => [track], getVideoTracks: () => [track] }));
    expect(closed).toHaveBeenCalledTimes(2);
  });
  it('closes the camera when the page is hidden', async () => {
    render(<PulseReader />);
    await start();
    const hidden = jest.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    hidden.mockRestore();
    expect(closed).toHaveBeenCalledTimes(1);
    expect(step()).toBe('failed');
  });
  it('says plainly when the camera is not allowed, and can be tried again', async () => {
    ask.mockRejectedValueOnce(new DOMException('no', 'NotAllowedError'));
    render(<PulseReader />);
    await start();
    expect(screen.getByText(/The camera is not allowed/)).toBeTruthy();
    await start('Try again');
    expect(step()).toBe('ready');
  });
});
