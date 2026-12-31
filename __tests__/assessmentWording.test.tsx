/**
 * What the Assessment says to a person: the coded answers come from the contract, and class 1 means that disease is
 * present. The dataset stores it the other way round, so a mix-up here would turn every result upside down.
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import Page from '../src/app/assessment/page';
import { predict } from '../src/lib/api';
import { CATEGORICAL_OPTIONS, type CategoricalFeatureId } from '../src/types/generated-features';
import { RESPONSE, beginAdvanced, choice, runDemo } from '../testing/assessmentStudio';
import type { PredictResponse } from '../src/types';

jest.mock('../src/lib/predictionAvailability', () => ({
  ...jest.requireActual('../src/lib/predictionAvailability'),
  PREDICTION_AVAILABILITY: { enabled: true, notice: 'test notice' },
}));
jest.mock('../src/lib/api', () => ({ predict: jest.fn(), warmUpPredictionService: jest.fn(), ApiError: class ApiError extends Error {} }));
const answer = predict as jest.MockedFunction<typeof predict>;

test('every coded answer is offered with the words of the contract, and "Not recorded" is never offered', () => {
  render(<Page />);
  beginAdvanced();
  for (const [id, options] of Object.entries(CATEGORICAL_OPTIONS) as [CategoricalFeatureId, (typeof CATEGORICAL_OPTIONS)[CategoricalFeatureId]][]) {
    for (const option of options) {
      const card = choice(id, option.code)?.closest('label');
      if (option.display_label === 'Not recorded') expect([id, option.code, card]).toEqual([id, option.code, undefined]);
      else expect([id, option.code, card?.textContent]).toEqual([id, option.code, expect.stringContaining(option.display_label)]);
    }
  }
  expect(document.querySelector('.studio select')).toBeNull();
});

const withThreshold = (cls: 0 | 1): PredictResponse => ({
  ...RESPONSE,
  prediction: { ...RESPONSE.prediction, class: cls, threshold_applied: 0.5, threshold_status: 'mathematical_model_operating_point' },
});

test.each([[1, 'present'], [0, 'absent']] as const)('class %i is worded as CAD %s', async (cls, word) => {
  answer.mockResolvedValue(withThreshold(cls));
  render(<Page />);
  runDemo();
  expect(await screen.findByText('Modelled probability of significant obstructive CAD')).toBeInTheDocument();
  expect(document.body.textContent).toContain(`classified as CAD ${word} (mathematical operating point, not a diagnosis)`);
  fireEvent.click(screen.getByRole('tab', { name: /why/i }));
  expect(screen.getByText(/Factors pushing the model toward CAD present/)).toBeInTheDocument();
  expect(screen.getByText(/Factors pushing the model toward CAD absent/)).toBeInTheDocument();
  expect(document.body.textContent).toContain('do not exactly decompose'); // the reasons are not percentage points
});
