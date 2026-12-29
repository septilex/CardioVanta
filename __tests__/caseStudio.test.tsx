/**
 * Case Studio: one step at a time, from choosing a patient to both results; a result never passes for changed values,
 * and choosing a reason points the heart at the part it relates to.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { validateFields } from '../src/lib/assessmentValidation';
import { FEATURE_ORDER } from '../src/types/generated-features';
import { BY_ID } from '../src/app/explorer/unified/content';
import { CASES, PART_OF } from '../src/content/cases';

const mockBefore = jest.fn();
const mockAfter = jest.fn();
const mockBeats = jest.fn();
jest.mock('../src/lib/api', () => ({
  ...jest.requireActual('../src/lib/api'),
  warmUpPredictionService: jest.fn(),
  predictBeforeScans: (...a: unknown[]) => mockBefore(...a),
  predict: (...a: unknown[]) => mockAfter(...a),
  countBeats: (...a: unknown[]) => mockBeats(...a),
}));
const mockRun = jest.fn();
jest.mock('../src/lib/ecg/model', () => ({
  ...jest.requireActual('../src/lib/ecg/model'),
  loadModel: async () => new Map(),
  runModel: (...a: unknown[]) => mockRun(...a),
}));
jest.mock('next/font/local', () => ({ __esModule: true, default: () => ({ variable: 'font' }) }));
jest.mock('next/dynamic', () => ({
  __esModule: true,
  default: () => {
    const Heart = ({ selectedId, walls, bpm }: { selectedId: string | null; bpm?: number | null; walls: { lit: string[]; face: string } | null }) => (
      <div data-testid="heart" data-bpm={bpm ? Math.round(bpm) : undefined}>{walls ? `lit ${walls.lit.join(' ')}, facing ${walls.face}` : (selectedId ?? 'whole')}</div>
    );
    return Heart;
  },
}));

import ECG_TEST from '../experiments/results/ecg_infarct_test.json';
import { ApiError } from '../src/lib/api';
import { BEFORE_FIELDS, closeCase } from '../src/lib/caseRecord';
import { CaseStudio } from '../src/app/case/CaseStudio';

const pushes = (ids: readonly string[]) => Object.fromEntries(ids.map((id, i) => [id, i % 2 ? -0.1 * i : 0.1 * i]));
const beforeAnswer = { probability: 0.85, contributions: pushes(BEFORE_FIELDS), outside_development_range: [], model: 'm' };
const afterAnswer = {
  prediction: { probability: 0.39 },
  development_range_warning: { features: ['age'] },
  explanation: { contributions: pushes(FEATURE_ORDER) },
};
const patient = (i: number) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${CASES[i].title}`) }));
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  mockBefore.mockReset().mockResolvedValue(beforeAnswer);
  mockAfter.mockReset().mockResolvedValue(afterAnswer);
  act(() => closeCase());
  render(<CaseStudio auc={{ hungary: 0.889, longBeach: 0.744 }} ecgTest={ECG_TEST.results} />);
});

describe('the prepared cases', () => {
  it('are six complete, valid sets of values', () => {
    expect(CASES).toHaveLength(6);
    for (const c of CASES) expect([c.id, validateFields(FEATURE_ORDER, c.values)]).toEqual([c.id, {}]);
  });
  it('only point at structures the heart model has', () => {
    for (const part of Object.values(PART_OF)) expect(BY_ID.has(part.id)).toBe(true);
  });
});

describe('running a case', () => {
  it('starts with six patients and nothing else to fill in', () => {
    expect(screen.getByRole('heading', { name: 'Choose a patient' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Age')).not.toBeInTheDocument();
    expect(mockBefore).not.toHaveBeenCalled();
  });

  it('shows the first result by itself, then the scans when asked', async () => {
    patient(0);
    expect(await screen.findByText('85%')).toBeInTheDocument();
    expect(mockBefore).toHaveBeenCalledTimes(1);
    expect(Object.keys(mockBefore.mock.calls[0][0])).toEqual([...BEFORE_FIELDS]);
    expect(screen.getAllByRole('button', { name: /(raises|lowers) it$/ })).toHaveLength(3);
    click('Add the scans');
    expect(await screen.findByText('The scans lowered it by 46 points.')).toBeInTheDocument();
    expect(screen.getByText('39%')).toBeInTheDocument();
    expect(screen.getByText(/Outside the range the model was built on: age/)).toBeInTheDocument();
    click('Before scans 85%');
    expect(screen.getByText('85%')).toBeInTheDocument();
  });

  it('keeps the numbers filled in, and marks a result as old until it is updated', async () => {
    patient(0);
    await screen.findByText('85%');
    click('Change the numbers');
    expect(screen.getByLabelText('Age')).toHaveValue(CASES[0].values.age);
    fireEvent.change(screen.getByLabelText('Age'), { target: { value: '70' } });
    click('Back to the result');
    expect(screen.getByText(/You changed the numbers/)).toBeInTheDocument();
    click('Update the result');
    await waitFor(() => expect(screen.queryByText(/You changed the numbers/)).not.toBeInTheDocument());
    expect(mockBefore.mock.calls[1][0].age).toBe(70);
    expect(mockAfter).not.toHaveBeenCalled();
  });

  it('runs the scans too when a scan value was changed', async () => {
    patient(0);
    await screen.findByText('85%');
    click('Change the numbers');
    fireEvent.change(screen.getByLabelText('Cholesterol'), { target: { value: '300' } });
    click('Show the result');
    expect(await screen.findByText('39%')).toBeInTheDocument();
    expect(mockAfter.mock.calls[0][0].chol).toBe(300);
  });

  it('does not send an empty value', async () => {
    patient(0);
    await screen.findByText('85%');
    click('Change the numbers');
    fireEvent.change(screen.getByLabelText('Age'), { target: { value: '' } });
    click('Show the result');
    expect(await screen.findByText('Enter a value.')).toBeInTheDocument();
    expect(mockBefore).toHaveBeenCalledTimes(1);
  });

  it('drops an answer that arrives after another case was opened', async () => {
    let answer: (v: unknown) => void = () => {};
    mockBefore.mockReturnValueOnce(new Promise((r) => (answer = r))).mockReturnValueOnce(new Promise(() => {}));
    patient(0);
    click('All patients');
    patient(1);
    await act(async () => answer(beforeAnswer));
    expect(screen.queryByText('85%')).not.toBeInTheDocument();
  });

  it('shows a plain message when the service fails, and can be tried again', async () => {
    mockBefore.mockRejectedValueOnce(new ApiError('The prediction service could not be reached.'));
    patient(0);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be reached');
    expect(mockBefore).toHaveBeenCalledTimes(1);
    click('Try again');
    expect(await screen.findByText('85%')).toBeInTheDocument();
  });

  it('turns the heart to the part a reason relates to', async () => {
    patient(0);
    await screen.findByText('85%');
    click(/^Show all/);
    click(/^Resting blood pressure/);
    await waitFor(() => expect(screen.getByTestId('heart')).toHaveTextContent('ascending-aorta'));
    click(/^Age/);
    expect(screen.getByTestId('heart')).toHaveTextContent('whole');
  });
});

describe('the ECG', () => {
  const real = global.fetch;
  // What HeartPy finds on the server in two of the samples (backend/tests/test_heartpy.py).
  const NORMAL = { rate: 73.27, at: [81.75, 166.25, 250.75, 333.5, 415.5, 496, 574.25, 650.5, 730, 810.75, 896, 982.5] };
  const INFERIOR = { rate: 69.55, at: [32.5, 119, 205.5, 292.25, 378.75, 464.75, 551.5, 637.75, 723.75, 809.75, 895.5, 981.5] };
  const file = (id: string) => new Uint8Array(readFileSync(join(__dirname, `../public/ecg/${id}.bin`))).buffer;
  beforeEach(() => {
    mockRun.mockReset().mockReturnValue([0.99, 0.97, 0.01, 0.4]);
    mockBeats.mockReset().mockResolvedValue(NORMAL);
    global.fetch = jest.fn(async (url: string) => ({ ok: true, arrayBuffer: async () => file(/ecg\/(.*)\.bin/.exec(url)![1]) })) as never;
    patient(0);
    click('See an ECG');
  });
  afterEach(() => {
    global.fetch = real;
  });
  const heart = () => screen.getByTestId('heart').textContent;

  it('lights the flagged walls, faces the most certain, and turns to another when asked', async () => {
    click('Infarct, two walls');
    await waitFor(() => expect(heart()).toBe('lit inferior lateral, facing inferior'));
    expect(screen.getByText('Signs of a heart attack: inferior wall and lateral wall.')).toBeTruthy();
    expect(screen.getByLabelText('Lead aVF').getAttribute('data-looking')).toBe('true');
    click(/^Show the lateral wall/);
    expect(heart()).toBe('lit inferior lateral, facing lateral');
    expect(screen.queryByRole('button', { name: /Show the front wall/ })).toBeNull(); // not flagged: nothing to show
  });
  it('never gives a recording with a dead lead to the model', async () => {
    click('A disconnected electrode');
    await waitFor(() => expect(screen.getByText(/Lead V3 has no signal/)).toBeTruthy());
    expect(mockRun).not.toHaveBeenCalled();
    expect(heart()).toBe('whole');
  });
  it('shows the heart rate, marks the beats and gives the heart that speed, only while the ECG is open', async () => {
    const bpm = () => screen.getByTestId('heart').getAttribute('data-bpm');
    click('Normal ECG');
    expect((await screen.findByText('73 beats a minute')).parentElement!.textContent).toBe('Heart rate: 73 beats a minute, evenly spaced');
    expect(bpm()).toBe('73');
    const [hz, leads] = mockBeats.mock.calls[0];
    expect([hz, leads.length, leads[0].length]).toEqual([100, 12, 1000]);
    const marks = [...document.querySelectorAll('.cs-beats')].map((p) => p.getAttribute('d')!.split('M').length - 1);
    expect(marks.reduce((a, b) => a + b)).toBe(12);
    click('Pick another');
    click('A disconnected electrode');
    await waitFor(() => expect(screen.getByText(/Lead V3 has no signal/)).toBeTruthy());
    expect(screen.queryByText(/^\d+ beats a minute$/)).toBeNull();
    expect(bpm()).toBeNull();
    expect(mockBeats).toHaveBeenCalledTimes(1); // a refused recording is not sent
    mockBeats.mockResolvedValue(INFERIOR);
    click('Pick another');
    click('Infarct, inferior wall');
    await waitFor(() => expect(bpm()).toBe('70'));
    click('Back to the result');
    expect(bpm()).toBeNull();
  });
  it('shows the model\'s answer while the beats are counted, and says when they are not', async () => {
    let answer!: (v: null) => void;
    mockBeats.mockReturnValue(new Promise((r) => (answer = r)));
    click('Infarct, inferior wall');
    expect(await screen.findByText('Counting the beats…')).toBeTruthy();
    expect(heart()).toMatch(/^lit/);
    await act(async () => answer(null));
    expect(screen.getByText('Could not count the beats.')).toBeTruthy();
    click('Pick another');
    mockBeats.mockRejectedValue(new ApiError('no', 503));
    click('Normal ECG');
    expect(await screen.findByText('The heart rate could not be loaded.')).toBeTruthy();
    expect(screen.getByTestId('heart').getAttribute('data-bpm')).toBeNull();
  });
  it('leaves the CAD estimate alone, and is cleared with the case', async () => {
    click('Infarct, inferior wall');
    await waitFor(() => expect(heart()).toMatch(/^lit/));
    click('Back to the result');
    expect(heart()).toBe('whole');
    expect(await screen.findByText('85%')).toBeInTheDocument();
    expect(mockBefore).toHaveBeenCalledTimes(1);
    click('All patients');
    patient(1);
    click('See an ECG');
    expect(screen.queryByLabelText('12-lead ECG')).toBeNull();
  });
  it('drops an answer that arrives after another ECG was opened', async () => {
    click('Infarct, inferior wall');
    click('Pick another');
    click('A disconnected electrode');
    await waitFor(() => expect(screen.getByText(/Lead V3 has no signal/)).toBeTruthy());
    expect(heart()).toBe('whole');
  });
});
