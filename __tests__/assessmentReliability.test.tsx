/**
 * Phase 1.1 reliability and data integrity of the Assessment Studio:
 *   A. every prediction failure becomes a plain message (never a raw object), the draft is kept, rejected values are
 *      marked and focused, and the person can correct and retry;
 *   B. a result is tied to the exact values it was calculated from and is never shown as current once they change;
 *   C. synthetic sample, edited sample scenario and blank research assessment are distinct, labelled states;
 *   D. the result wording keeps model output, calibration evidence, external validation and clinical validity apart;
 *   E. a missing specialist result is explained honestly and blocks the prediction without losing the draft.
 *
 * No real service is contacted: `fetch` is replaced in every test that goes through the real `predict()`.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'framer-motion';
import Page from '../src/app/assessment/page';
import { predict } from '../src/lib/api';
import { errorFromResponse, fieldErrorsFrom, isPredictResponse, normalizeError } from '../src/lib/apiErrors';
import { UNAVAILABLE_CODE } from '../src/lib/predictionAvailability';
import { SYNTHETIC_SAMPLE } from '../src/app/assessment/studio/fields';
import {
  RESPONSE,
  TEST_PROFILE,
  begin,
  beginAdvanced,
  beginAdvancedDemo,
  beginDemo,
  choice,
  chosen,
  confirmButton,
  fillAll,
  openReview,
  prepareReview,
  runDemo,
  setField,
} from '../testing/assessmentStudio';

jest.mock('../src/lib/predictionAvailability', () => ({
  ...jest.requireActual('../src/lib/predictionAvailability'),
  PREDICTION_AVAILABILITY: { enabled: true, notice: 'test notice' },
}));

// The real module (real ApiError and error normalisation); only predict is replaceable per test.
jest.mock('../src/lib/api', () => ({
  ...jest.requireActual('../src/lib/api'),
  predict: jest.fn(),
  warmUpPredictionService: jest.fn(),
}));

const realPredict: typeof predict = jest.requireActual('../src/lib/api').predict;
const mockPredict = predict as jest.MockedFunction<typeof predict>;
const originalFetch = global.fetch;

/** A fetch that answers once with the given status and body (or a body that is not JSON). */
function respond(status: number, body?: unknown, notJson = false) {
  return jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: notJson ? async () => { throw new SyntaxError('Unexpected token <'); } : async () => body,
  }) as unknown as typeof fetch;
}

/** The page's predict goes through the real client with the given fetch. */
function throughRealClient(fetchImpl: typeof fetch) {
  global.fetch = fetchImpl;
  mockPredict.mockImplementation((data, signal) => realPredict(data, signal));
}

const formAlert = () => document.querySelector('.st-alert') as HTMLElement | null;
/** The form-level error summary (each rejected field also has its own inline alert). */
async function findFormAlert() {
  await waitFor(() => expect(formAlert()).not.toBeNull());
  const alert = formAlert() as HTMLElement;
  expect(alert).toHaveAttribute('role', 'alert');
  return alert;
}
const banner = () => document.querySelector('.st-sample-banner') as HTMLElement | null;
const chip = () => document.querySelector('.cv-chip')?.textContent ?? null;
const resultHeading = () => screen.getByRole('heading', { level: 1, name: /^(Your result|Previous result)$/ });

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});
beforeEach(() => {
  jest.clearAllMocks();
  mockPredict.mockReset();
});
afterEach(() => {
  global.fetch = originalFetch;
});

/* ─────────────────────────────── A. API errors: the normaliser ─────────────────────────────── */

describe('API error normalisation (unit)', () => {
  it('maps a FastAPI 422 to field errors by loc, with the contract label and no raw object', () => {
    const e = errorFromResponse(
      422,
      { detail: [{ type: 'less_than_equal', loc: ['body', 'chol'], msg: 'Input should be less than or equal to 603', input: 9999, ctx: { le: 603 } }] },
      UNAVAILABLE_CODE,
      'n',
    );
    expect(e.kind).toBe('validation');
    expect(e.retryable).toBe(false);
    expect(Object.keys(e.fieldErrors)).toEqual(['chol']);
    expect(e.fieldErrors.chol).toBe('Not accepted by the prediction service: Input should be less than or equal to 603.');
    expect(JSON.stringify(e)).not.toMatch(/\[object Object\]|"ctx"|"input"/);
  });

  it('maps a 422 whose message names the field (model validator), stripping "Value error, "', () => {
    const errors = fieldErrorsFrom([{ loc: ['body'], msg: 'Value error, ca must be one of 0, 1, 2, 3' }]);
    expect(errors).toEqual({ ca: expect.stringContaining('must be one of 0, 1, 2, 3') });
    expect(errors.ca).not.toMatch(/Value error/);
  });

  it('ignores 422 detail that is not the documented shape, and unknown field names', () => {
    expect(fieldErrorsFrom('bad input')).toEqual({});
    expect(fieldErrorsFrom({ chol: 'x' })).toEqual({});
    expect(fieldErrorsFrom([null, 3, { loc: ['body', 'not_a_field'], msg: 'nope' }])).toEqual({});
    const e = errorFromResponse(422, { detail: { nested: { object: true } } }, UNAVAILABLE_CODE, 'n');
    expect(e.kind).toBe('validation');
    expect(e.fieldErrors).toEqual({});
    expect(typeof e.message).toBe('string');
  });

  it.each([
    [400, 'bad_request', false],
    [401, 'unauthorized', false],
    [403, 'unauthorized', false],
    [429, 'rate_limited', true],
    [500, 'server', true],
    [502, 'server', true],
    [504, 'server', true],
    [418, 'unknown', true],
  ])('status %i is "%s" (retryable: %s) with fixed text', (status, kind, retryable) => {
    const e = errorFromResponse(status, { detail: { secret: 'stack trace' } }, UNAVAILABLE_CODE, 'n');
    expect(e).toMatchObject({ kind, retryable, status });
    expect(e.message).not.toMatch(/stack trace|object/i);
  });

  it('treats the containment code as a pause, showing its notice', () => {
    const e = errorFromResponse(503, { code: UNAVAILABLE_CODE, detail: 'Paused for maintenance.' }, UNAVAILABLE_CODE, 'fallback');
    expect(e).toMatchObject({ kind: 'unavailable', retryable: false, message: 'Paused for maintenance.' });
    expect(errorFromResponse(503, { code: UNAVAILABLE_CODE }, UNAVAILABLE_CODE, 'fallback').message).toBe('fallback');
  });

  it('accepts only a response with a probability between 0 and 1', () => {
    expect(isPredictResponse(RESPONSE)).toBe(true);
    for (const bad of [null, 'x', {}, { prediction: {} }, { prediction: { probability: '0.3' } }, { prediction: { probability: 1.2 } }, { prediction: { probability: NaN } }]) {
      expect(isPredictResponse(bad)).toBe(false);
    }
  });

  it('normalises thrown values by shape: timeout, network, ApiError-shaped, and anything else', () => {
    expect(normalizeError(Object.assign(new Error('t'), { name: 'TimeoutError' })).kind).toBe('timeout');
    expect(normalizeError(new TypeError('Failed to fetch')).kind).toBe('network');
    expect(normalizeError({ status: 500, message: 'Backend is down' })).toMatchObject({ kind: 'server', message: 'Backend is down' });
    expect(normalizeError({ status: 503, code: UNAVAILABLE_CODE, message: 'Paused' })).toMatchObject({ kind: 'unavailable', retryable: false });
    // A message that is not plain text is replaced by the fixed text for its kind.
    expect(normalizeError({ status: 500, message: '[object Object]' }).message).toMatch(/had a problem/);
    expect(normalizeError({ status: 500, message: { detail: 1 } }).message).toMatch(/had a problem/);
    expect(normalizeError('boom').kind).toBe('unknown');
    expect(normalizeError(undefined).kind).toBe('unknown');
  });
});

describe('predict() client (unit, fetch replaced)', () => {
  const body = TEST_PROFILE;

  it('rejects a 422 with an ApiError carrying the normalised field errors', async () => {
    global.fetch = respond(422, { detail: [{ loc: ['body', 'trestbps'], msg: 'Input should be greater than or equal to 80' }] });
    await expect(realPredict(body)).rejects.toMatchObject({
      name: 'ApiError',
      status: 422,
      normalized: { kind: 'validation', fieldErrors: { trestbps: expect.stringContaining('greater than or equal to 80') } },
    });
  });

  it('rejects a non-JSON error body with the status-based message', async () => {
    global.fetch = respond(502, undefined, true);
    await expect(realPredict(body)).rejects.toMatchObject({ status: 502, normalized: { kind: 'server', retryable: true } });
  });

  it('rejects a network failure as "network"', async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Failed to fetch')) as unknown as typeof fetch;
    await expect(realPredict(body)).rejects.toMatchObject({ name: 'ApiError', normalized: { kind: 'network', retryable: true } });
  });

  it('passes an abort through untouched', async () => {
    global.fetch = jest.fn().mockRejectedValue(Object.assign(new Error('aborted'), { name: 'AbortError' })) as unknown as typeof fetch;
    await expect(realPredict(body)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it.each([
    ['a body that is not JSON', respond(200, undefined, true)],
    ['an object without a prediction', respond(200, { ok: true })],
    ['a probability outside 0–1', respond(200, { prediction: { probability: 7 } })],
  ])('rejects a 200 with %s as "malformed"', async (_label, impl) => {
    global.fetch = impl;
    await expect(realPredict(body)).rejects.toMatchObject({ normalized: { kind: 'malformed' } });
  });

  it('keeps the containment code on the error', async () => {
    global.fetch = respond(503, { code: UNAVAILABLE_CODE, detail: 'Paused.' });
    await expect(realPredict(body)).rejects.toMatchObject({ status: 503, code: UNAVAILABLE_CODE, normalized: { kind: 'unavailable', message: 'Paused.' } });
  });
});

/* ─────────────────────────────── A. API errors: the page ─────────────────────────────── */

describe('Prediction failures on the page', () => {
  it('a 422 does not crash: plain summary, field message, focus on the rejected input, draft kept, then fix and resubmit', async () => {
    throughRealClient(respond(422, { detail: [{ type: 'less_than_equal', loc: ['body', 'chol'], msg: 'Input should be less than or equal to 603', ctx: { le: 603 } }] }));
    render(<Page />);
    beginAdvanced();
    fillAll();
    openReview();
    fireEvent.click(confirmButton());

    const alert = await findFormAlert();
    expect(alert).toHaveTextContent('did not accept some of the values');
    expect(alert.textContent).not.toMatch(/\[object Object\]|less_than_equal|ctx/);
    // The summary names the rejected input and links to it.
    expect(within(alert).getByRole('button', { name: 'Serum Cholesterol' })).toBeInTheDocument();
    expect(alert).toHaveTextContent('Input should be less than or equal to 603');
    // Not retryable as is: the same values would be rejected again.
    expect(within(alert).queryByRole('button', { name: /Try again/i })).toBeNull();

    const chol = screen.getByLabelText('Serum Cholesterol');
    await waitFor(() => expect(document.activeElement).toBe(chol));
    expect(chol).toHaveAttribute('aria-invalid', 'true');
    expect(document.getElementById('chol-error')).toHaveTextContent('less than or equal to 603');
    // Every value of the draft is still there.
    expect(chol).toHaveValue(200);
    expect(screen.getByLabelText('Age')).toHaveValue(45);
    expect(chosen('thal')).toBe('2');

    // Correct the value: its message clears and the summary says it changed.
    setField('chol', 210);
    expect(chol).toHaveAttribute('aria-invalid', 'false');
    expect(alert).toHaveTextContent('changed since');

    throughRealClient(respond(200, RESPONSE));
    openReview();
    fireEvent.click(confirmButton());
    await screen.findByRole('tablist', { name: /Result views/i });
    expect(mockPredict).toHaveBeenCalledTimes(2);
    expect(mockPredict.mock.calls[1][0]).toEqual({ ...TEST_PROFILE, chol: 210 });
  });

  it('a 422 in Guided Assessment opens the step of the rejected input', async () => {
    throughRealClient(respond(422, { detail: [{ loc: ['body', 'trestbps'], msg: 'Input should be greater than or equal to 80' }] }));
    render(<Page />);
    prepareReview();
    fireEvent.click(confirmButton());
    await findFormAlert();
    expect(screen.getByRole('heading', { level: 1, name: 'Resting blood pressure' })).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Resting Blood Pressure')));
  });

  it('a network failure keeps the values and recovers by keyboard with "Try again"', async () => {
    throughRealClient(jest.fn().mockRejectedValue(new TypeError('Failed to fetch')) as unknown as typeof fetch);
    render(<Page />);
    prepareReview();
    fireEvent.click(confirmButton());
    const alert = await findFormAlert();
    expect(alert).toHaveTextContent('could not be reached');
    const retry = within(alert).getByRole('button', { name: /Try again/i });
    throughRealClient(respond(200, RESPONSE));
    retry.focus();
    expect(document.activeElement).toBe(retry);
    fireEvent.click(retry); // keyboard activation of a native button dispatches click
    await screen.findByRole('tablist', { name: /Result views/i });
    expect(mockPredict.mock.calls[1][0]).toEqual(mockPredict.mock.calls[0][0]);
  });

  it.each([
    [500, { detail: { trace: ['frame'] } }, /had a problem/, true],
    [429, { detail: 'slow down' }, /Too many requests/, true],
    [401, { detail: 'no' }, /refused this request/, false],
    [400, { detail: [{ weird: true }] }, /could not read this request/, false],
  ])('status %i shows plain text (retry offered: %s)', async (status, body, text, retryable) => {
    throughRealClient(respond(status as number, body));
    render(<Page />);
    prepareReview();
    fireEvent.click(confirmButton());
    const alert = await findFormAlert();
    expect(alert).toHaveTextContent(text as RegExp);
    expect(alert.textContent).not.toMatch(/\[object Object\]|frame|weird/);
    expect(Boolean(within(alert).queryByRole('button', { name: /Try again/i }))).toBe(retryable);
    // The review and its values are still there.
    expect(screen.getByRole('heading', { level: 1, name: 'Review your answers' })).toBeInTheDocument();
  });

  it('a malformed success response shows no result and no number', async () => {
    throughRealClient(respond(200, { prediction: { probability: 'high' } }));
    const { container } = render(<Page />);
    prepareReview();
    fireEvent.click(confirmButton());
    const alert = await findFormAlert();
    expect(alert).toHaveTextContent('could not read');
    expect(screen.queryByRole('tablist', { name: /Result views/i })).toBeNull();
    expect(container.textContent).not.toMatch(/\d+(\.\d+)?\s?%/);
  });

  it('does not send a second request while one is in flight', () => {
    mockPredict.mockImplementation(() => new Promise(() => {}));
    render(<Page />);
    beginAdvancedDemo();
    openReview();
    fireEvent.click(confirmButton());
    fireEvent.click(confirmButton());
    fireEvent.submit(document.querySelector('form') as HTMLFormElement);
    expect(mockPredict).toHaveBeenCalledTimes(1);
  });
});

/* ─────────────────────────────── B. Stale results ─────────────────────────────── */

async function toResult() {
  fireEvent.click(confirmButton());
  await screen.findByRole('tablist', { name: /Result views/i });
}

/** From the result: back to the review, then into the group holding `group`. */
async function editGroup(group: RegExp) {
  fireEvent.click(screen.getByRole('button', { name: /Edit inputs/ }));
  fireEvent.click(await screen.findByRole('button', { name: group }));
}

async function viewResult(name: string) {
  fireEvent.click(screen.getAllByRole('button', { name })[0]);
  await screen.findByRole('tablist', { name: /Result views/i });
}

describe('Stale-result invalidation', () => {
  it('Guided: a result is labelled previous, with a comparison, once an input changes; current again when restored', async () => {
    mockPredict.mockResolvedValue(RESPONSE);
    render(<Page />);
    runDemo();
    await screen.findByRole('tablist', { name: /Result views/i });
    expect(resultHeading()).toHaveTextContent('Your result');

    await editGroup(/Edit Patient Profile/);
    setField('age', 70);
    await viewResult('View previous result (inputs changed)');
    expect(resultHeading()).toHaveTextContent('Previous result');
    const notice = screen.getByText(/Result from previous inputs — the current assessment has changed\./).closest('.st-callout') as HTMLElement;
    const table = within(notice).getByRole('table', { name: /changed since this result/ });
    const row = within(table).getByRole('row', { name: /Age/ });
    expect(row).toHaveTextContent('58');
    expect(row).toHaveTextContent('70');
    expect(within(table).getAllByRole('row')).toHaveLength(2); // header + the one changed input

    // Restoring the value makes the result current again.
    await editGroup(/Edit Patient Profile/);
    setField('age', 58);
    await viewResult('View last result');
    expect(resultHeading()).toHaveTextContent('Your result');
    expect(screen.queryByText(/Result from previous inputs/)).toBeNull();
  });

  it('Advanced: the stale notice offers to analyze the current values, which sends exactly those', async () => {
    mockPredict.mockResolvedValue(RESPONSE);
    render(<Page />);
    beginAdvancedDemo();
    openReview();
    await toResult();
    await editGroup(/Edit Vitals & Laboratory/);
    setField('chol', 300);
    await viewResult('View previous result (inputs changed)');
    expect(screen.getByText(/Result from previous inputs/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review and analyze the current values' }));
    await screen.findByRole('heading', { level: 1, name: 'Review your answers' });
    await toResult();
    expect(mockPredict.mock.calls[1][0]).toEqual({ ...SYNTHETIC_SAMPLE, chol: 300 });
    expect(resultHeading()).toHaveTextContent('Your result');
  });

  it('a response that arrives after the inputs changed is kept as a previous result, never opened as current', async () => {
    let resolve!: (r: typeof RESPONSE) => void;
    mockPredict.mockImplementationOnce(() => new Promise((r) => { resolve = r; }));
    render(<Page />);
    beginAdvancedDemo();
    openReview();
    fireEvent.click(confirmButton());
    // Simulate the values changing before the response lands (e.g. the person edits in another view).
    setField('age', 61);
    resolve(RESPONSE);
    await screen.findByRole('button', { name: 'View previous result (inputs changed)' });
    expect(screen.queryByRole('tablist', { name: /Result views/i })).toBeNull();
  });

  it('New assessment and reset drop the result', async () => {
    mockPredict.mockResolvedValue(RESPONSE);
    render(<Page />);
    runDemo();
    await screen.findByRole('tablist', { name: /Result views/i });
    fireEvent.click(screen.getByRole('button', { name: 'New assessment' }));
    await waitFor(() => expect(screen.queryByRole('tablist', { name: /Result views/i })).toBeNull());
    expect(screen.queryByRole('button', { name: /View (last|previous) result/ })).toBeNull();
    // Whatever screen follows, a new assessment starts with no values and no result to reopen.
    if (!screen.queryByLabelText('Age')) begin();
    expect(screen.getByLabelText('Age')).toHaveValue(null);
    expect(screen.queryByRole('button', { name: /View (last|previous) result/ })).toBeNull();
  });
});

/* ─────────────────────────────── C. Sample provenance ─────────────────────────────── */

describe('Sample provenance', () => {
  it('starts as synthetic sample data in Guided Assessment with all 13 values loaded', () => {
    render(<Page />);
    beginDemo();
    expect(chip()).toBe('SYNTHETIC DEMO DATA');
    expect(banner()).toHaveTextContent('SYNTHETIC DEMO DATA.');
    expect(banner()).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByLabelText('Age')).toHaveValue(58);
    expect(chosen('thal')).toBe('3');
  });

  it('one edit makes it an edited sample scenario, stated in text (not colour), and naming the edit', () => {
    render(<Page />);
    beginDemo();
    setField('age', 59);
    expect(chip()).toBe('EDITED SAMPLE SCENARIO');
    expect(banner()).toHaveTextContent('Edited sample scenario — this assessment includes modified values.');
    expect(banner()).toHaveTextContent('1 of 13 values differ from the synthetic sample (Age); the other 12 are still synthetic demo values.');
    expect(document.body.textContent).not.toMatch(/SYNTHETIC DEMO DATA\./);
  });

  it('counts several edits, survives navigation, and returns to synthetic when every value is restored', () => {
    render(<Page />);
    beginDemo();
    setField('age', 59);
    setField('chol', 250);
    expect(banner()).toHaveTextContent('2 of 13 values differ from the synthetic sample (Age, Serum Cholesterol)');
    fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
    expect(banner()).toHaveTextContent('2 of 13 values differ');
    expect(screen.getByLabelText('Serum Cholesterol')).toHaveValue(250);
    setField('age', 58);
    setField('chol', 260);
    expect(chip()).toBe('SYNTHETIC DEMO DATA');
  });

  it('Advanced: same states; the lead text follows them', () => {
    render(<Page />);
    beginAdvancedDemo();
    expect(screen.getByText(/These fields hold synthetic demo values/)).toBeInTheDocument();
    setField('trestbps', 150);
    expect(screen.getByText(/These fields hold the synthetic demo values with your edits/)).toBeInTheDocument();
    expect(chip()).toBe('EDITED SAMPLE SCENARIO');
  });

  it('exiting an edited sample asks first; "Keep editing" keeps everything; confirming clears all 13 values', () => {
    render(<Page />);
    beginAdvancedDemo();
    setField('age', 59);
    fireEvent.click(screen.getByRole('button', { name: 'Exit sample mode' }));
    const group = screen.getByRole('group', { name: /Exit sample mode\? This clears all 13 values, including your 1 edited value/ });
    expect(document.activeElement).toBe(within(group).getByRole('button', { name: 'Clear all values' }));
    fireEvent.click(within(group).getByRole('button', { name: 'Keep editing' }));
    expect(screen.getByLabelText('Age')).toHaveValue(59);

    fireEvent.click(screen.getByRole('button', { name: 'Exit sample mode' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear all values' }));
    for (const id of Object.keys(SYNTHETIC_SAMPLE)) {
      const el = document.getElementById(id) as HTMLElement;
      if (el.getAttribute('role') === 'radiogroup') expect(chosen(id as keyof typeof SYNTHETIC_SAMPLE)).toBe('');
      else expect(el).toHaveValue(null);
    }
    expect(banner()).toBeNull();
    expect(chip()).toBeNull();
  });

  it('exiting an unedited sample clears at once, and a blank assessment stays blank', () => {
    render(<Page />);
    beginDemo();
    fireEvent.click(screen.getByRole('button', { name: 'Exit sample mode' }));
    expect(screen.getByLabelText('Age')).toHaveValue(null);
    expect(banner()).toBeNull();
    setField('age', 50);
    expect(banner()).toBeNull(); // entering a value never turns a blank assessment into a sample
    expect(chip()).toBeNull();
  });

  it('Start Blank Assessment has no sample values and no sample label', () => {
    render(<Page />);
    begin();
    expect(screen.getByLabelText('Age')).toHaveValue(null);
    expect(banner()).toBeNull();
    expect(chip()).toBeNull();
  });

  it('the review marks each value as synthetic or edited in an edited scenario', () => {
    render(<Page />);
    beginAdvancedDemo();
    setField('age', 59);
    openReview();
    const review = document.querySelector('.st-review') as HTMLElement;
    const age = within(review).getByText('Age').closest('div') as HTMLElement;
    expect(age).toHaveTextContent('Edited');
    const chol = within(review).getByText('Serum Cholesterol').closest('div') as HTMLElement;
    expect(chol).toHaveTextContent('Synthetic sample value');
  });

  it('the result inherits the provenance of the values it was calculated from', async () => {
    mockPredict.mockResolvedValue(RESPONSE);
    render(<Page />);
    beginAdvancedDemo();
    setField('age', 59);
    openReview();
    await toResult();
    const results = document.getElementById('result-section') as HTMLElement;
    expect(results).toHaveTextContent('Edited sample scenario. This result comes from the synthetic sample scenario with 1 modified value (Age)');
    expect(results.textContent).not.toMatch(/SYNTHETIC DEMO DATA/);
  });

  it('a result from blank values carries no sample label', async () => {
    mockPredict.mockResolvedValue(RESPONSE);
    render(<Page />);
    prepareReview();
    await toResult();
    expect((document.getElementById('result-section') as HTMLElement).textContent).not.toMatch(/SYNTHETIC|sample scenario/i);
  });
});

/* ─────────────────────────────── D. Result wording ─────────────────────────────── */

describe('Result wording', () => {
  it('shows a static number and separates model output, calibration, external validation and clinical validity', async () => {
    mockPredict.mockResolvedValue(RESPONSE);
    render(<Page />);
    prepareReview();
    await toResult();
    const summary = screen.getByRole('tabpanel', { name: /Result/i });
    // Final value at once (no count-up from 0).
    expect(summary.querySelector('.st-res-number')).toHaveTextContent('29.8');
    const evidence = within(summary).getByLabelText('How to read this number');
    const terms = within(evidence).getAllByRole('term').map((t) => t.textContent);
    expect(terms).toEqual(['Model output', 'Calibration evidence', 'External validation', 'Clinical validity']);
    expect(evidence).toHaveTextContent('242 patients');
    expect(evidence).toHaveTextContent('Not established for this 13-input model.');
    expect(evidence).toHaveTextContent('Not clinically validated.');
    const text = summary.textContent ?? '';
    expect(text).not.toMatch(/calibrated ensemble|confidence interval|95%|externally validated|is clinically validated/i);
    // Attributions are described as the model's response, never as causes.
    expect(text).toMatch(/not what causes heart disease/);
    expect(text).not.toMatch(/(raises|increases|lowers|reduces) your risk|caused by your|because of your/i);
  });

  it('attribution labels describe the model, not the patient or causes', async () => {
    mockPredict.mockResolvedValue(RESPONSE);
    render(<Page />);
    prepareReview();
    await toResult();
    const summary = screen.getByRole('tabpanel', { name: /Result/i });
    expect(summary).toHaveTextContent('Toward a higher estimate');
    expect(summary).toHaveTextContent('Toward a lower estimate');
  });
});

/* ─────────────────────────────── E. Missing specialist results ─────────────────────────────── */

describe('Missing specialist results', () => {
  it('each specialist step names its investigation and separates a negative result from a missing one', () => {
    render(<Page />);
    beginDemo();
    const seen = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const strong = Array.from(document.querySelectorAll('strong')).find((s) => /^Specialist investigation:/.test(s.textContent ?? ''));
      if (strong) {
        seen.add(strong.textContent as string);
        const note = strong.closest('[role="note"]') as HTMLElement;
        expect(note).toHaveTextContent('cannot produce an estimate without this result');
        expect(note).toHaveTextContent('never fills in, averages or estimates a missing result');
        expect(note).toHaveTextContent('recorded as normal or negative');
        expect(note).toHaveTextContent('do not choose an option to stand in for it');
      }
      const next = screen.queryByRole('button', { name: /^Continue/ });
      if (!next) break;
      fireEvent.click(next);
    }
    expect([...seen].sort()).toEqual([
      'Specialist investigation: Coronary fluoroscopy.',
      'Specialist investigation: Exercise ECG.',
      'Specialist investigation: Exercise stress test.',
      'Specialist investigation: Thallium perfusion scan.',
    ]);
  });

  it('offers no "Not recorded" code to stand in for a missing result', () => {
    render(<Page />);
    beginAdvanced();
    expect(choice('ca', 4)).toBeNull();
    expect(choice('thal', 0)).toBeNull();
    expect(choice('ca', 0)).not.toBeNull(); // a recorded 0 vessels stays available
  });

  it.each(['thalach', 'oldpeak', 'ca', 'thal'] as const)('a missing %s blocks the prediction, focuses it and keeps the rest', async (missing) => {
    render(<Page />);
    beginAdvanced();
    fillAll(Object.fromEntries(Object.entries(TEST_PROFILE).filter(([id]) => id !== missing)));
    openReview();
    fireEvent.click(confirmButton());
    expect(mockPredict).not.toHaveBeenCalled();
    const target = document.getElementById(missing) as HTMLElement;
    await waitFor(() => expect(target.contains(document.activeElement) || document.activeElement === target).toBe(true));
    expect(screen.getByLabelText('Age')).toHaveValue(45);
    expect(chosen('sex')).toBe('1');
  });
});
