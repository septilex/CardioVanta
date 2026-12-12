/**
 * Assessment Studio Phase 1.1: the measurement workspace.
 * - sample mode is opt-in, synthetic, labelled everywhere and never leaks into a normal assessment;
 * - numeric controls never invent a value (steppers need an entered value; the slider spans development data only);
 * - the field guide follows the selected field and states no clinical norms;
 * - the live summary marks missing values and opens the field it lists.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Page from '../src/app/assessment/page';
import { predict } from '../src/lib/api';
import { SYNTHETIC_SAMPLE } from '../src/app/assessment/studio/fields';
import { RESPONSE, begin, chosen, confirmButton, openReview, openStep, setField } from '../testing/assessmentStudio';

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
const exploreSample = () => fireEvent.click(screen.getByRole('button', { name: 'Explore with Sample Data' }));

describe('Sample mode', () => {
  beforeEach(() => jest.clearAllMocks());

  it('fills only synthetic values, and labels them as sample data', () => {
    render(<Page />);
    exploreSample();
    expect(screen.getByRole('note')).toHaveTextContent(/Sample data\..*synthetic.*no real person/);
    expect(screen.getByText('Synthetic sample values')).toBeInTheDocument();
    expect(screen.getByLabelText('Age')).toHaveValue(SYNTHETIC_SAMPLE.age);
    expect(chosen('sex')).toBe(String(SYNTHETIC_SAMPLE.sex));
  });

  it('uses only codes the contract offers, never a missing-value code', () => {
    expect(SYNTHETIC_SAMPLE.ca).not.toBe(4);
    expect(SYNTHETIC_SAMPLE.thal).not.toBe(0);
    render(<Page />);
    exploreSample();
    for (const id of ['sex', 'fbs', 'restecg', 'exang', 'slope', 'cp', 'ca', 'thal'] as const) {
      expect(chosen(id)).toBe(String(SYNTHETIC_SAMPLE[id]));
    }
  });

  it('never pre-fills a normal assessment', () => {
    render(<Page />);
    begin();
    expect(screen.getByLabelText('Age')).toHaveValue(null);
    expect(screen.queryByText('Synthetic sample values')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Exit sample mode' })).toBeNull();
  });

  it('clears every value on exit', () => {
    render(<Page />);
    exploreSample();
    fireEvent.click(screen.getByRole('button', { name: 'Exit sample mode' }));
    expect(screen.getByLabelText('Age')).toHaveValue(null);
    expect(chosen('sex')).toBe('');
    expect(screen.getAllByText('Missing')).toHaveLength(13);
    expect(screen.queryByText('Synthetic sample values')).toBeNull();
  });

  it('marks a result computed from sample data', async () => {
    mockPredict.mockResolvedValueOnce(RESPONSE);
    render(<Page />);
    exploreSample();
    openReview();
    fireEvent.click(confirmButton());
    await screen.findByRole('tablist', { name: /Result views/i });
    expect(mockPredict.mock.calls[0][0]).toEqual(SYNTHETIC_SAMPLE);
    expect(screen.getAllByText(/synthetic sample/i).length).toBeGreaterThan(0);
  });
});

describe('Numeric measurement controls', () => {
  it('keeps the step buttons disabled until a value is typed, so they never invent one', () => {
    render(<Page />);
    begin();
    const up = screen.getByRole('button', { name: 'Increase Age by 1' });
    expect(up).toBeDisabled();
    setField('age', 50);
    expect(up).toBeEnabled();
    fireEvent.click(up);
    expect(screen.getByLabelText('Age')).toHaveValue(51);
    fireEvent.click(screen.getByRole('button', { name: 'Decrease Age by 1' }));
    expect(screen.getByLabelText('Age')).toHaveValue(50);
  });

  it('labels the slider as the development-data span, not a reference range', () => {
    render(<Page />);
    begin();
    const slider = screen.getByRole('slider', { name: /Age, adjust within the development-data span/ });
    expect(slider).toHaveAttribute('aria-valuetext', 'No value entered');
    expect(screen.getAllByText('Development-data span · not a reference range').length).toBeGreaterThan(0);
    fireEvent.change(slider, { target: { value: '60' } });
    expect(screen.getByLabelText('Age')).toHaveValue(60);
  });

  it('accepts a typed value outside the span and says so', () => {
    render(<Page />);
    begin();
    setField('age', 90);
    expect(screen.getByText(/outside this span\. It is accepted and will be flagged/)).toBeInTheDocument();
  });

  it('lets ST depression go negative, as the contract allows', () => {
    render(<Page />);
    begin();
    openStep(/^03 Exercise Response$/);
    setField('oldpeak', 0.1);
    fireEvent.click(screen.getByRole('button', { name: 'Decrease ST Depression Induced by Exercise by 0.1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Decrease ST Depression Induced by Exercise by 0.1' }));
    expect(screen.getByLabelText('ST Depression Induced by Exercise')).toHaveValue(-0.1);
  });
});

describe('Field guide', () => {
  it('follows the selected field and calls the development range what it is', () => {
    render(<Page />);
    begin();
    const guide = screen.getByRole('complementary', { name: 'Field guide' });
    expect(within(guide).getByRole('heading', { level: 2, name: 'Age' })).toBeInTheDocument();
    expect(guide).toHaveTextContent(/not a clinical reference range/);
    openStep(/^04 Diagnostic Markers$/);
    fireEvent.focus(document.querySelector('input[name="thal"]') as HTMLElement);
    expect(within(guide).getByRole('heading', { level: 2, name: 'Thallium Stress Test' })).toBeInTheDocument();
    expect(guide).toHaveTextContent('Specialist test');
    expect(guide).toHaveTextContent(/Code 0 marks a value missing in the source data/);
  });
});

describe('Measurement summary', () => {
  it('shows missing values and opens the field it lists', async () => {
    render(<Page />);
    begin();
    const summary = screen.getByRole('heading', { level: 2, name: 'Your measurements' }).closest('section')!;
    expect(within(summary).getAllByText('Missing')).toHaveLength(13);
    setField('age', 52);
    expect(within(summary).getAllByText('Missing')).toHaveLength(12);
    fireEvent.click(within(summary).getByRole('button', { name: /Serum Cholesterol/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Vitals & Laboratory' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Serum Cholesterol')).toHaveFocus());
  });
});

describe('Stage workspaces', () => {
  it('draws the educational ST diagram from the entries and says it is not a recording', () => {
    render(<Page />);
    begin();
    openStep(/^03 Exercise Response$/);
    expect(screen.getByRole('img', { name: /Enter ST depression and choose a slope/ })).toBeInTheDocument();
    setField('oldpeak', 1.5);
    setField('slope', 1);
    expect(screen.getByRole('img', { name: 'Schematic beat with 1.5 mm of ST depression and a flat ST segment.' })).toBeInTheDocument();
    expect(screen.getByText(/Not an ECG recording, a monitor, or anyone's trace/)).toBeInTheDocument();
  });

  it('flags the specialist investigations on the diagnostic stage', () => {
    render(<Page />);
    begin();
    openStep(/^04 Diagnostic Markers$/);
    expect(screen.getByText(/come from specialist investigations/)).toBeInTheDocument();
  });

  it('keeps the research-prototype notice visible while measuring', () => {
    render(<Page />);
    begin();
    expect(screen.getByText(/Research prototype · not a diagnosis · do not enter real patient information/)).toBeInTheDocument();
  });
});
