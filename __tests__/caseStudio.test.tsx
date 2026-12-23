/**
 * Case Studio: a case runs from start to both results on one screen, a result never passes for changed values,
 * and choosing a reason points the heart at the part it relates to.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { validateFields } from '../src/lib/assessmentValidation';
import { FEATURE_ORDER } from '../src/types/generated-features';
import { BY_ID } from '../src/app/explorer/unified/content';
import { CASES, PART_OF } from '../src/content/cases';

const mockBefore = jest.fn();
const mockAfter = jest.fn();
jest.mock('../src/lib/api', () => ({
  ...jest.requireActual('../src/lib/api'),
  warmUpPredictionService: jest.fn(),
  predictBeforeScans: (...a: unknown[]) => mockBefore(...a),
  predict: (...a: unknown[]) => mockAfter(...a),
}));
jest.mock('next/font/local', () => ({ __esModule: true, default: () => ({ variable: 'font' }) }));
jest.mock('next/dynamic', () => ({
  __esModule: true,
  default: () => {
    const Heart = ({ selectedId }: { selectedId: string | null }) => <div data-testid="heart">{selectedId ?? 'whole'}</div>;
    return Heart;
  },
}));

import { ApiError } from '../src/lib/api';
import { BEFORE_FIELDS, openCase } from '../src/lib/caseRecord';
import { CaseStudio } from '../src/app/case/CaseStudio';

const pushes = (ids: readonly string[]) => Object.fromEntries(ids.map((id, i) => [id, i % 2 ? -0.1 * i : 0.1 * i]));
const beforeAnswer = { probability: 0.85, contributions: pushes(BEFORE_FIELDS), outside_development_range: [], model: 'm' };
const afterAnswer = {
  prediction: { probability: 0.39 },
  development_range_warning: { features: ['age'] },
  explanation: { contributions: pushes(FEATURE_ORDER) },
};
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  mockBefore.mockReset().mockResolvedValue(beforeAnswer);
  mockAfter.mockReset().mockResolvedValue(afterAnswer);
  act(() => openCase(CASES[0].id));
  render(<CaseStudio auc={{ hungary: 0.889, longBeach: 0.744 }} />);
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
  it('goes from start to both results without leaving the screen', async () => {
    click('Estimate before scans');
    expect(await screen.findByText('85%')).toBeInTheDocument();
    expect(Object.keys(mockBefore.mock.calls[0][0])).toEqual([...BEFORE_FIELDS]);
    click('Add the scan results');
    expect(await screen.findByText('39%')).toBeInTheDocument();
    expect(screen.getByText('Adding the scans lowered the estimate by 46 points.')).toBeInTheDocument();
    expect(screen.getByText(/Outside the range the model was built on: age/)).toBeInTheDocument();
  });

  it('marks results as old when a value changes, and only those that used it', async () => {
    click('Estimate before scans');
    await screen.findByText('85%');
    fireEvent.change(screen.getByLabelText('Cholesterol'), { target: { value: '300' } });
    expect(screen.queryByText(/You changed the values/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Age'), { target: { value: '70' } });
    expect(screen.getByText(/You changed the values/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Run again with these values' })).toBeInTheDocument();
  });

  it('does not send an empty value', async () => {
    fireEvent.change(screen.getByLabelText('Age'), { target: { value: '' } });
    click('Estimate before scans');
    expect(await screen.findByText('Enter a value.')).toBeInTheDocument();
    expect(mockBefore).not.toHaveBeenCalled();
  });

  it('drops an answer that arrives after another case was opened', async () => {
    let answer: (v: unknown) => void = () => {};
    mockBefore.mockReturnValue(new Promise((r) => (answer = r)));
    click('Estimate before scans');
    click(CASES[1].title);
    await act(async () => answer(beforeAnswer));
    expect(screen.queryByText('85%')).not.toBeInTheDocument();
  });

  it('shows a plain message when the service fails, and can be tried again', async () => {
    mockBefore.mockRejectedValueOnce(new ApiError('The prediction service could not be reached.'));
    click('Estimate before scans');
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be reached');
    click('Estimate before scans');
    expect(await screen.findByText('85%')).toBeInTheDocument();
  });

  it('turns the heart to the part a reason relates to', async () => {
    click('Estimate before scans');
    await screen.findByText('85%');
    click(/^Show all/);
    click(/^Resting blood pressure/);
    await waitFor(() => expect(screen.getByTestId('heart')).toHaveTextContent('ascending-aorta'));
    click(/^Age/);
    expect(screen.getByTestId('heart')).toHaveTextContent('whole');
  });
});
