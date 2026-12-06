/**
 * Interaction states of the Assessment Studio: progress, review and edit, loading, error and retry, the API's
 * containment response, the result tabs (keyboard), returning to the form, and inactive stages staying out of the
 * keyboard order. The containment switch is opened for this file only; the shipped closed state is covered by
 * containment.test.tsx.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'framer-motion';
import Page from '../src/app/assessment/page';
import { predict, ApiError } from '../src/lib/api';
import { RESPONSE, begin, confirmButton, fillAll, openReview, openStep, prepareReview, setField } from '../testing/assessmentStudio';

jest.mock('../src/lib/predictionAvailability', () => ({
  ...jest.requireActual('../src/lib/predictionAvailability'),
  PREDICTION_AVAILABILITY: { enabled: true, notice: 'test notice' },
}));

jest.mock('../src/lib/api', () => ({
  predict: jest.fn(),
  warmUpPredictionService: jest.fn(),
  ApiError: class ApiError extends Error {
    status?: number;
    code?: string;
    constructor(msg: string, status?: number, code?: string) {
      super(msg);
      this.status = status;
      this.code = code;
    }
  },
}));

const mockPredict = predict as jest.MockedFunction<typeof predict>;

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});
beforeEach(() => jest.clearAllMocks());

async function generate() {
  prepareReview();
  fireEvent.click(confirmButton());
  await screen.findByRole('tablist', { name: /Result views/i });
}

describe('Progress and review', () => {
  it('shows overall progress and the current step for assistive technology', () => {
    render(<Page />);
    begin();
    const nav = screen.getByRole('navigation', { name: 'Assessment steps' });
    expect(nav).toHaveTextContent('Step 1 of 5');
    expect(nav).toHaveTextContent('0 / 13 entered');
    expect(screen.getByRole('button', { name: '01 Patient Profile' })).toHaveAttribute('aria-current', 'step');
    setField('age', 50);
    expect(nav).toHaveTextContent('1 / 13 entered');
    openStep(/^03 Exercise Response$/);
    expect(nav).toHaveTextContent('Step 3 of 5');
    expect(screen.getByRole('button', { name: '03 Exercise Response' })).toHaveAttribute('aria-current', 'step');
  });

  it('groups the review by the four stages and returns to a stage to edit it', () => {
    render(<Page />);
    prepareReview();
    // The live measurement summary also groups by stage; this test is about the review itself.
    const review = within(document.querySelector('.st-review') as HTMLElement);
    for (const title of ['Patient Profile', 'Vitals & Laboratory', 'Exercise Response', 'Diagnostic Markers']) {
      expect(review.getByRole('heading', { level: 3, name: new RegExp(title) })).toBeInTheDocument();
    }
    const vitals = review.getByRole('heading', { level: 3, name: /Vitals & Laboratory/ }).closest('section')!;
    expect(vitals).toHaveTextContent('Normal'); // the resting ECG code shown as its contract label
    expect(vitals).toHaveTextContent('200 mg/dl');
    expect(screen.getByText(/runs the existing CardioVanta research model/)).toBeInTheDocument();
    fireEvent.click(within(vitals).getByRole('button', { name: /Edit/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Vitals & Laboratory' })).toBeInTheDocument();
    expect(screen.getByLabelText('Serum Cholesterol')).toHaveValue(200);
  });
});

describe('Loading state', () => {
  it('marks the form busy and announces that it is waiting, without inventing progress', () => {
    mockPredict.mockImplementationOnce(() => new Promise(() => {}));
    const { container } = render(<Page />);
    prepareReview();
    expect(screen.getByRole('status')).toHaveTextContent(/All 13 inputs ready/i);
    fireEvent.click(confirmButton());
    expect(container.querySelector('form')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('status')).toHaveTextContent(/Waiting for the model/i);
    expect(container.textContent).not.toMatch(/\d+(\.\d+)?\s?%/);
  });
});

describe('Errors', () => {
  it('keeps the message on screen and retries the same request on "Try again"', async () => {
    mockPredict.mockRejectedValueOnce(new ApiError('Backend is down', 500)).mockResolvedValueOnce(RESPONSE);
    render(<Page />);
    prepareReview();
    fireEvent.click(confirmButton());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Backend is down');
    fireEvent.click(within(alert).getByRole('button', { name: /Try again/i }));
    await screen.findByRole('tablist', { name: /Result views/i });
    expect(mockPredict).toHaveBeenCalledTimes(2);
    expect(mockPredict.mock.calls[1][0]).toEqual(mockPredict.mock.calls[0][0]);
  });

  it('treats the API containment response as a pause: notice shown, no retry offered', async () => {
    mockPredict.mockRejectedValueOnce(new ApiError('Predictions are paused (test).', 503, 'predictions_temporarily_unavailable'));
    render(<Page />);
    prepareReview();
    fireEvent.click(confirmButton());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Predictions are paused (test).');
    expect(within(alert).queryByRole('button')).toBeNull();
  });
});

describe('Results panel', () => {
  it('shows exactly the returned probability (text for assistive technology and the sentence)', async () => {
    mockPredict.mockResolvedValueOnce(RESPONSE);
    render(<Page />);
    await generate();
    const summary = screen.getByRole('tabpanel', { name: /Result/i });
    expect(within(summary).getAllByText('29.8%').length).toBeGreaterThanOrEqual(2);
    expect(summary).toHaveTextContent('No validated decision threshold is configured. Probability only.');
    expect(summary.textContent).not.toMatch(/\b(low|moderate|high)[- ]risk\b/i);
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Your result' }));
  });

  it('supports arrow keys, Home and End with a roving tab index; inactive panels are hidden', async () => {
    mockPredict.mockResolvedValueOnce(RESPONSE);
    render(<Page />);
    await generate();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Result', 'Why', 'Technical audit']);
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    tabs[0].focus();
    fireEvent.keyDown(tabs[0], { key: 'ArrowRight' });
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Why' })).toHaveAttribute('aria-selected', 'true'));
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Why' }));
    expect(document.getElementById('ax-tabpanel-summary')).toHaveAttribute('hidden');
    expect(document.getElementById('ax-tabpanel-why')).not.toHaveAttribute('hidden');
    fireEvent.keyDown(document.activeElement as Element, { key: 'End' });
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Technical audit' })).toHaveAttribute('aria-selected', 'true'));
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowRight' });
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Result' })).toHaveAttribute('aria-selected', 'true'));
    fireEvent.keyDown(document.activeElement as Element, { key: 'Home' });
    expect(screen.getByRole('tab', { name: 'Result' })).toHaveAttribute('aria-selected', 'true');
  });

  it('states each contribution and its direction in text, not only by colour', async () => {
    mockPredict.mockResolvedValueOnce(RESPONSE);
    render(<Page />);
    await generate();
    fireEvent.click(screen.getByRole('tab', { name: 'Why' }));
    const panel = screen.getByRole('tabpanel', { name: 'Why' });
    expect(within(panel).getByText('Chest Pain Type').closest('li')).toHaveTextContent('-0.450, toward CAD absent');
    expect(within(panel).getByText('Number of Major Vessels').closest('li')).toHaveTextContent('+0.330, toward CAD present');
  });

  it('returns to the form with the same inputs, and can reopen the last result', async () => {
    mockPredict.mockResolvedValueOnce(RESPONSE);
    render(<Page />);
    begin();
    fillAll();
    setField('age', 61);
    openReview();
    fireEvent.click(confirmButton());
    await screen.findByRole('tablist', { name: /Result views/i });
    fireEvent.click(screen.getByRole('button', { name: /Edit inputs/i }));
    await waitFor(() => expect(screen.getByLabelText('Age')).toHaveValue(61));
    fireEvent.click(screen.getAllByRole('button', { name: /View last result/i })[0]);
    await screen.findByRole('tablist', { name: /Result views/i });
    expect(mockPredict).toHaveBeenCalledTimes(1);
  });
});

describe('Keyboard order', () => {
  it('keeps inactive stages and the hidden confirmation out of the tab order', () => {
    const { container } = render(<Page />);
    begin();
    const grids = container.querySelectorAll('.ax-fields-grid');
    expect(grids).toHaveLength(4);
    expect(grids[0]).not.toHaveAttribute('hidden');
    [grids[1], grids[2], grids[3]].forEach((g) => expect(g).toHaveAttribute('hidden'));
    expect(container.querySelector('.ax-final-btn-group')).toHaveAttribute('hidden');
    openStep(/^04 Diagnostic Markers$/);
    expect(grids[3]).not.toHaveAttribute('hidden');
    expect(grids[0]).toHaveAttribute('hidden');
    openReview();
    expect(container.querySelector('.ax-final-btn-group')).not.toHaveAttribute('hidden');
  });
});
