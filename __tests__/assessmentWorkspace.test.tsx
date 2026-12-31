/**
 * Assessment Studio: the two ways to enter values and the review they share.
 * - Guided Assessment (default): one measurement or a small related group at a time, plain inputs, nothing prefilled;
 * - Research / Advanced Assessment: all 13 inputs in four groups, with technical details on request;
 * - switching modes keeps every entered value; both modes send exactly the same request;
 * - specialist investigations are marked, with no guessing; the review marks problems and blocks submission;
 * - the assessment opens with the synthetic demo profile in all 13 fields, labelled as demo data; a blank
 *   assessment is one explicit action away and holds no demo value.
 */
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import Page from '../src/app/assessment/page';
import { predict } from '../src/lib/api';
import { SYNTHETIC_SAMPLE } from '../src/app/assessment/studio/fields';
import { validateFields } from '../src/lib/assessmentValidation';
import { FEATURE_ORDER } from '../src/types/generated-features';
import type { PredictRequest } from '../src/types';
import { RESPONSE, TEST_PROFILE, begin, beginAdvanced, beginAdvancedDemo, beginDemo, choice, chosen, confirmButton, fillAll, openReview, runDemo, setField } from '../testing/assessmentStudio';

jest.mock('../src/lib/predictionAvailability', () => ({
  ...jest.requireActual('../src/lib/predictionAvailability'),
  PREDICTION_AVAILABILITY: { enabled: true, notice: 'unused' },
}));

jest.mock('../src/lib/api', () => ({
  predict: jest.fn(),
  warmUpPredictionService: jest.fn(),
  ApiError: class ApiError extends Error {},
}));

const mockPredict = predict as jest.MockedFunction<typeof predict>;
const continueButton = () => screen.getByRole('button', { name: /^Continue/ });
const visible = (el: Element) => !el.closest('[hidden]');

beforeEach(() => jest.clearAllMocks());

describe('Mode selection', () => {
  it('leads with the recommended Guided Assessment, then the demo, and offers Advanced and Blank as quieter options', () => {
    render(<Page />);
    expect(screen.getByText('Recommended')).toBeInTheDocument();
    const guided = screen.getByRole('button', { name: /^Begin Guided Assessment/ });
    const demo = screen.getByRole('button', { name: /^Run Demo Prediction/ });
    expect(guided).toHaveClass('st-btn--primary');
    expect(demo).toHaveClass('st-btn--secondary');
    expect(guided.compareDocumentPosition(demo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(guided).toHaveAccessibleDescription(/Start here if this is your first time/);
    expect(screen.getByText(/Have all 13 measurements\?/)).toContainElement(
      screen.getByRole('button', { name: 'Research / Advanced Assessment' }),
    );
    expect(screen.getByText(/Both use the same research model and need all 13 valid measurements/)).toBeInTheDocument();
  });
});

describe('Guided Assessment', () => {
  it('asks one small group at a time with plain, empty inputs and no sliders or steppers', () => {
    const { container } = render(<Page />);
    begin();
    expect(screen.getByRole('heading', { level: 1, name: 'About the person' })).toBeInTheDocument();
    const shown = Array.from(container.querySelectorAll('.as-step')).filter(visible);
    expect(shown).toHaveLength(1);
    expect(shown[0].querySelectorAll('.as-field')).toHaveLength(2);
    expect(screen.getByLabelText('Age')).toHaveValue(null);
    expect(chosen('sex')).toBe('');
    expect(screen.queryByRole('slider')).toBeNull();
    expect(screen.queryByRole('button', { name: /Increase|Decrease/ })).toBeNull();
    expect(container.querySelector('.st-review')).toBeNull();
  });

  it('offers an optional "Why do we ask?" for each measurement, closed by default', () => {
    render(<Page />);
    begin();
    const why = screen.getAllByText('Why do we ask?')[0].closest('details')!;
    expect(why).not.toHaveAttribute('open');
    expect(why).toHaveTextContent('Age in years when the measurements were taken.');
    expect(why).toHaveTextContent('cannot produce an estimate without this one');
  });

  it('marks specialist investigations and asks the person not to guess', () => {
    render(<Page />);
    begin();
    fillAll();
    for (let i = 0; i < 4; i += 1) fireEvent.click(continueButton());
    expect(screen.getByRole('heading', { level: 1, name: 'Exercise stress test' })).toBeInTheDocument();
    const note = screen.getByRole('note');
    expect(note).toHaveTextContent('Specialist investigation: Exercise stress test.');
    expect(note).toHaveTextContent('Please do not guess or estimate it.');
    expect(note).toHaveTextContent(/cannot produce an estimate without this result/);
  });

  it('keeps the research-prototype notice visible while entering values', () => {
    render(<Page />);
    begin();
    expect(screen.getByText(/Research prototype · not a diagnosis · do not enter real patient information/)).toBeInTheDocument();
  });
});

describe('Research / Advanced Assessment', () => {
  it('shows all 13 inputs in the four groups, with specialist inputs marked', () => {
    const { container } = render(<Page />);
    beginAdvanced();
    const groups = screen.getAllByRole('heading', { level: 2 }).filter((h) => h.classList.contains('as-group-title'));
    expect(groups.map((g) => g.textContent?.replace(/^\d+|\d+ \/ \d+$/g, '').trim())).toEqual([
      'Patient Profile', 'Vitals & Laboratory', 'Exercise Response', 'Diagnostic Markers',
    ]);
    const fields = Array.from(container.querySelectorAll('.as-field')).filter(visible);
    expect(fields).toHaveLength(13);
    expect(within(container.querySelector('.as-advanced') as HTMLElement).getAllByText('Specialist test')).toHaveLength(7);
    expect(screen.queryByRole('slider')).toBeNull();
  });

  it('shows the model input, unit and accepted options on request, never the missing-value code', () => {
    render(<Page />);
    beginAdvanced();
    const details = screen.getAllByText('Details').map((s) => s.closest('details')!);
    const thal = details.find((d) => /Model input: thal(?!ach)/.test(d.textContent ?? ''))!;
    expect(thal).not.toHaveAttribute('open');
    expect(thal).toHaveTextContent('Accepted options:');
    expect(thal).toHaveTextContent("The contract's code for a value missing in the source data is not offered.");
    expect(choice('thal', 0)).toBeNull();
    expect(choice('ca', 4)).toBeNull();
    const chol = details.find((d) => d.textContent?.includes('Model input: chol'))!;
    expect(chol).toHaveTextContent('mg/dl');
  });
});

describe('Switching modes', () => {
  it('keeps every entered value in both directions', () => {
    render(<Page />);
    begin();
    setField('age', 50);
    setField('sex', 1);
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Research / Advanced' }));
    expect(screen.getByRole('status')).toHaveTextContent('Switched to Research / Advanced Assessment. Your 2 entered values are kept.');
    expect(screen.getByLabelText('Age')).toHaveValue(50);
    expect(chosen('sex')).toBe('1');
    setField('chol', 210);
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Guided Assessment' }));
    expect(screen.getByRole('status')).toHaveTextContent('Your 3 entered values are kept.');
    // Guided resumes at the first question that still has an empty value.
    expect(screen.getByRole('heading', { level: 1, name: 'Resting blood pressure' })).toBeInTheDocument();
    expect(screen.getByLabelText('Age')).toHaveValue(50);
    expect(screen.getByLabelText('Serum Cholesterol')).toHaveValue(210);
  });

  it('sends exactly the same request from either mode', async () => {
    mockPredict.mockReturnValue(new Promise(() => {}));
    const first = render(<Page />);
    beginAdvanced();
    fillAll();
    openReview();
    await act(async () => fireEvent.click(confirmButton()));
    first.unmount();

    render(<Page />);
    begin();
    fillAll();
    openReview();
    await act(async () => fireEvent.click(confirmButton()));

    expect(mockPredict).toHaveBeenCalledTimes(2);
    expect(mockPredict.mock.calls[0][0]).toEqual(TEST_PROFILE);
    expect(mockPredict.mock.calls[1][0]).toEqual(mockPredict.mock.calls[0][0]);
    expect(Object.keys(mockPredict.mock.calls[1][0])).toEqual(Object.keys(mockPredict.mock.calls[0][0]));
  });
});

describe('Review', () => {
  it('marks an invalid value in its group and sends nothing until it is corrected', async () => {
    const { container } = render(<Page />);
    beginAdvanced();
    fillAll({ ...TEST_PROFILE, chol: 0 });
    openReview();
    expect(screen.getByRole('status')).toHaveTextContent('1 of 13 inputs need correcting before anything is sent.');
    const vitals = screen.getByRole('heading', { level: 3, name: /Vitals & Laboratory/ }).closest('section')!;
    expect(vitals).toHaveAttribute('data-incomplete');
    expect(vitals).toHaveTextContent('1 to fix');
    expect(within(vitals).getByText(/greater than 10 mg/)).toBeInTheDocument();
    await act(async () => {
      fireEvent.submit(container.querySelector('form') as HTMLFormElement);
    });
    expect(mockPredict).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Serum Cholesterol')).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('Synthetic demo data', () => {
  it('uses the existing synthetic sample, which satisfies the model contract', () => {
    expect(validateFields(FEATURE_ORDER, SYNTHETIC_SAMPLE as PredictRequest)).toEqual({});
    expect(Object.keys(SYNTHETIC_SAMPLE).sort()).toEqual([...FEATURE_ORDER].sort());
    expect(SYNTHETIC_SAMPLE.ca).not.toBe(4);
    expect(SYNTHETIC_SAMPLE.thal).not.toBe(0);
  });

  it('opens Guided Assessment with all 13 demo values in the fields, labelled as demo data', () => {
    render(<Page />);
    beginDemo();
    expect(screen.getByRole('heading', { level: 1, name: 'About the person' })).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(/SYNTHETIC DEMO DATA\..*synthetic.*no real person/);
    expect(screen.getByText('SYNTHETIC DEMO DATA', { selector: '.cv-chip' })).toBeInTheDocument();
    expect(screen.getByLabelText('Age')).toHaveValue(SYNTHETIC_SAMPLE.age);
    expect(chosen('sex')).toBe(String(SYNTHETIC_SAMPLE.sex));
    // Every other guided question holds its demo value too (the questions are hidden, not emptied).
    for (const id of FEATURE_ORDER) {
      const el = document.getElementById(id) as HTMLInputElement;
      const shown = el.getAttribute('role') === 'radiogroup' ? chosen(id) : el.value;
      expect(shown).toBe(String(SYNTHETIC_SAMPLE[id]));
    }
  });

  it('opens Research / Advanced Assessment with the same values', () => {
    render(<Page />);
    beginAdvancedDemo();
    expect(screen.getByText('Enter all 13 measurements')).toBeInTheDocument();
    for (const id of FEATURE_ORDER) {
      const el = document.getElementById(id) as HTMLInputElement;
      const shown = el.getAttribute('role') === 'radiogroup' ? chosen(id) : el.value;
      expect(shown).toBe(String(SYNTHETIC_SAMPLE[id]));
    }
    expect(screen.getByText('SYNTHETIC DEMO DATA', { selector: '.cv-chip' })).toBeInTheDocument();
  });

  it('keeps demo values, and any edit to them, through navigation and mode switches', () => {
    render(<Page />);
    beginDemo();
    setField('age', 61);
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Research / Advanced' }));
    expect(screen.getByLabelText('Age')).toHaveValue(61);
    expect(screen.getByLabelText('Serum Cholesterol')).toHaveValue(SYNTHETIC_SAMPLE.chol);
    openReview();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByLabelText('Age')).toHaveValue(61);
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Guided Assessment' }));
    expect(screen.getByLabelText('Age')).toHaveValue(61);
  });

  it('runs the demo prediction from the introduction and shows a labelled demo result', async () => {
    mockPredict.mockResolvedValueOnce(RESPONSE);
    render(<Page />);
    runDemo();
    await screen.findByRole('tablist', { name: /Result views/i });
    expect(mockPredict).toHaveBeenCalledTimes(1);
    expect(mockPredict.mock.calls[0][0]).toEqual(SYNTHETIC_SAMPLE);
    expect(screen.getAllByText(/SYNTHETIC DEMO DATA/).length).toBeGreaterThan(1);
    expect(screen.getByText(/not a real patient's prediction/)).toBeInTheDocument();
  });

  it('shows the problem and offers a retry when the demo prediction fails', async () => {
    mockPredict.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(RESPONSE);
    render(<Page />);
    runDemo();
    const alert = await screen.findByRole('alert');
    fireEvent.click(within(alert).getByRole('button', { name: /Try again/i }));
    await screen.findByRole('tablist', { name: /Result views/i });
    expect(mockPredict).toHaveBeenCalledTimes(2);
    expect(mockPredict.mock.calls[1][0]).toEqual(SYNTHETIC_SAMPLE);
  });

  it('starts a blank assessment that holds no demo value and no demo label', () => {
    render(<Page />);
    begin();
    expect(screen.getByLabelText('Age')).toHaveValue(null);
    expect(chosen('sex')).toBe('');
    expect(screen.queryByRole('button', { name: 'Exit sample mode' })).toBeNull();
    expect(screen.queryByText('SYNTHETIC DEMO DATA')).toBeNull();
  });

  it('clears every demo value on Exit sample mode', () => {
    render(<Page />);
    beginDemo();
    fireEvent.click(screen.getByRole('button', { name: 'Exit sample mode' }));
    expect(screen.getByLabelText('Age')).toHaveValue(null);
    expect(chosen('sex')).toBe('');
    expect(screen.queryByRole('button', { name: 'Exit sample mode' })).toBeNull();
  });

  it('does not overwrite values on re-render', () => {
    const view = render(<Page />);
    beginDemo();
    setField('age', 72);
    view.rerender(<Page />);
    expect(screen.getByLabelText('Age')).toHaveValue(72);
  });
});
