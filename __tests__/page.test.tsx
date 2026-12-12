/**
 * Assessment Studio: Discover → four stages → Review → one request to POST /api/v1/predict.
 * The containment switch is opened for this file only; the shipped closed state is in containment.test.tsx.
 */
import React from 'react';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import Page from '../src/app/assessment/page';
import { predict, ApiError } from '../src/lib/api';
import { RESPONSE, TEST_PROFILE, begin, chosen, confirmButton, fillAll, prepareReview } from '../testing/assessmentStudio';

jest.mock('../src/lib/predictionAvailability', () => ({
  ...jest.requireActual('../src/lib/predictionAvailability'),
  PREDICTION_AVAILABILITY: { enabled: true, notice: 'test notice' },
}));

jest.mock('../src/lib/api', () => ({
  predict: jest.fn(),
  warmUpPredictionService: jest.fn(),
  ApiError: class ApiError extends Error {
    status?: number;
    constructor(msg: string, status?: number) {
      super(msg);
      this.status = status;
    }
  },
}));

const mockPredict = predict as jest.MockedFunction<typeof predict>;

const LABELS = [
  'Age', 'Sex', 'Resting Blood Pressure', 'Serum Cholesterol', 'Fasting Blood Sugar > 120 mg/dl', 'Resting ECG Results',
  'Maximum Heart Rate Achieved', 'Exercise Induced Angina', 'ST Depression Induced by Exercise',
  'Slope of Peak Exercise ST Segment', 'Chest Pain Type', 'Number of Major Vessels', 'Thallium Stress Test',
];

describe('Discover screen', () => {
  beforeEach(() => jest.clearAllMocks());

  it('introduces the assessment, its limits and the warning, then begins', () => {
    render(<Page />);
    expect(screen.getByRole('heading', { level: 1, name: /Your heart is extraordinary\. Understanding it should be simple\./ })).toBeInTheDocument();
    expect(screen.getByText(/Not clinically validated or a medical diagnosis/)).toBeInTheDocument();
    expect(screen.getByText(/Do not enter real patient information\./)).toBeInTheDocument();
    expect(screen.getByText('Anatomical illustration · Not patient imaging.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Age')).toBeNull(); // the form is not shown until the person begins
    begin();
    expect(screen.getByRole('heading', { level: 1, name: 'About the person' })).toBeInTheDocument();
  });
});

describe('Assessment form', () => {
  beforeEach(() => jest.clearAllMocks());

  it('renders all 13 fields, empty: no measurement is defaulted or guessed', () => {
    render(<Page />);
    begin();
    for (const label of LABELS) {
      const control = screen.getByLabelText(label);
      if (control.getAttribute('role') === 'radiogroup') {
        // A coded input: a group of choice cards, none chosen.
        expect(within(control).getAllByRole('radio', { hidden: true }).some((r) => (r as HTMLInputElement).checked)).toBe(false);
      } else {
        expect((control as HTMLInputElement).value).toBe('');
      }
    }
  });

  it('keeps entered values while moving between stages', () => {
    render(<Page />);
    begin();
    fireEvent.change(screen.getByLabelText('Age'), { target: { value: '55' } });
    fireEvent.click(screen.getByRole('radio', { name: /^Female/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Previous/ }));
    expect(screen.getByLabelText('Age')).toHaveValue(55);
    expect(chosen('sex')).toBe('0');
  });

  it('triggers POST /api/v1/predict with correct data and no threshold when Analyze is clicked', async () => {
    mockPredict.mockResolvedValueOnce(RESPONSE);
    render(<Page />);
    prepareReview();
    fireEvent.click(confirmButton());
    expect(screen.getAllByText(/Analyzing/i).length).toBeGreaterThan(0);

    await waitFor(() => expect(mockPredict).toHaveBeenCalledTimes(1));
    const sent = mockPredict.mock.calls[0][0];
    expect(Object.keys(sent)).toHaveLength(13);
    expect(sent).toEqual(TEST_PROFILE);
    expect(sent).not.toHaveProperty('threshold');
  });

  it('renders successful probability, threshold status, explanation and the outcome-mapping disclosure', async () => {
    mockPredict.mockResolvedValueOnce({
      ...RESPONSE,
      prediction: { probability: 0.85, threshold_applied: null, class: null, threshold_status: 'No threshold applied' },
      development_range_warning: { outside_development_range: true, features: ['age'], note: 'Age is out of range' },
    });
    render(<Page />);
    prepareReview();
    fireEvent.click(confirmButton());

    await screen.findByRole('tablist', { name: /Result views/i });
    expect(screen.getAllByText(/85\.0/).length).toBeGreaterThan(0);
    expect(screen.getByText(/No threshold applied/i)).toBeInTheDocument();
    expect(screen.getByText(/Features outside observed development-data range: Age/i)).toBeInTheDocument();
    expect(screen.getByText(/not a diagnosis or a prediction of future cardiovascular events/i)).toBeInTheDocument();
    expect(screen.getByText(/Outcome mapping: interim/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Technical audit' }));
    expect(screen.getByText(/Audit note for test/i)).toBeInTheDocument();
    expect(document.getElementById('ax-tabpanel-audit')).not.toHaveAttribute('hidden');
  });

  it('renders error state on API failure', async () => {
    mockPredict.mockRejectedValueOnce(new ApiError('Backend is down'));
    render(<Page />);
    prepareReview();
    fireEvent.click(confirmButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(/Backend is down/i);
  });

  it('prevents multiple API calls on repeated clicks', () => {
    mockPredict.mockImplementationOnce(() => new Promise(() => {}));
    render(<Page />);
    prepareReview();
    const button = confirmButton();
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(button).toBeDisabled();
    expect(mockPredict).toHaveBeenCalledTimes(1);
  });

  it('clears state when reset is clicked during loading', async () => {
    let signal: AbortSignal | undefined;
    mockPredict.mockImplementationOnce((_data, s) => {
      signal = s;
      return new Promise(() => {});
    });
    render(<Page />);
    prepareReview();
    fireEvent.click(confirmButton());
    expect(screen.getAllByText(/Analyzing/i).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /^Reset$/ }));
    await waitFor(() => expect(screen.queryByText(/Analyzing/i)).not.toBeInTheDocument());
    expect(signal?.aborted).toBe(true);
    expect(screen.getByLabelText('Age')).toHaveValue(null); // every answer cleared
  });

  it('handles abort timeout gracefully', async () => {
    jest.useFakeTimers();
    try {
      let signal: AbortSignal | undefined;
      mockPredict.mockImplementationOnce((_data, s) => {
        signal = s;
        return new Promise(() => {});
      });
      render(<Page />);
      prepareReview();
      fireEvent.click(confirmButton());

      await act(async () => {
        jest.advanceTimersByTime(5_000);
      });
      expect(screen.getByRole('status')).toHaveTextContent(/waking up/i);

      await act(async () => {
        jest.advanceTimersByTime(70_000);
      });
      expect(within(screen.getByRole('alert')).getByText(/took too long to respond/i)).toBeInTheDocument();
      expect(signal?.aborted).toBe(true);
      expect(confirmButton()).not.toBeDisabled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('lets the person enter a partial profile without anything being sent', () => {
    render(<Page />);
    begin();
    fillAll({ age: 50, sex: 1 });
    expect(mockPredict).not.toHaveBeenCalled();
  });
});
