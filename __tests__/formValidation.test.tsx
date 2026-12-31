/**
 * Form validation for the Assessment Studio (src/lib/assessmentValidation.ts, src/app/assessment/page.tsx).
 *
 * The validator's rules come from the generated clinical contract; the API's Pydantic model stays authoritative. The
 * form uses noValidate, so CardioVanta's own validation decides what is sent, with one consistent message per field.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import Page from '../src/app/assessment/page';
import { predict } from '../src/lib/api';
import { PHYSICAL_LIMITS, firstInvalid, validateField, validateFields } from '../src/lib/assessmentValidation';
import { CATEGORICAL_OPTIONS, DEVELOPMENT_RANGES, FEATURE_ORDER } from '../src/types/generated-features';
import { TEST_PROFILE, begin, choice, confirmButton, fillAll, openReview, prepareReview, setField, stepEyebrow } from '../testing/assessmentStudio';

jest.mock('../src/lib/predictionAvailability', () => ({
  ...jest.requireActual('../src/lib/predictionAvailability'),
  PREDICTION_AVAILABILITY: { enabled: true, notice: 'test notice' },
}));

jest.mock('../src/lib/api', () => ({
  predict: jest.fn(),
  warmUpPredictionService: jest.fn(),
  ApiError: class ApiError extends Error {},
}));

const mockPredict = predict as jest.MockedFunction<typeof predict>;

describe('validateField (contract-driven rules)', () => {
  it('accepts a complete, contract-valid profile', () => {
    expect(validateFields(FEATURE_ORDER, TEST_PROFILE)).toEqual({});
  });

  it.each([
    ['age', Number.NaN, 'Enter a value.'],
    ['chol', Number.POSITIVE_INFINITY, 'Enter a number.'],
    ['oldpeak', undefined, 'Enter a value.'],
  ] as const)('rejects a missing or non-finite %s', (field, value, message) => {
    expect(validateField(field, value)).toBe(message);
  });

  it('applies the age entry limit at its exact boundaries', () => {
    expect(validateField('age', 0)).toMatch(/greater than 0/);
    expect(validateField('age', 0.5)).toBeNull();
    expect(validateField('age', 111)).toBeNull();
    expect(validateField('age', -1)).toMatch(/greater than 0/);
    expect(validateField('age', 45.5)).toBeNull();
  });

  it('does not invent clinical limits the contract does not have', () => {
    expect(validateField('chol', 900)).toBeNull();
    expect(validateField('trestbps', 40)).toBeNull();
    expect(validateField('oldpeak', -0.5)).toBeNull();
  });

  it.each([
    ['age', 150, 'This is too high to be a real measurement. Enter 125 years or less.'],
    ['trestbps', 500, 'This is too high to be a real measurement. Enter 350 mm Hg or less.'],
    ['chol', 5.2, 'This is too low to be a real measurement. Enter a value greater than 10 mg/dl.'], // mmol/L by mistake
    ['thalach', 900, 'This is too high to be a real measurement. Enter 300 beats per minute or less.'],
    ['oldpeak', 40, 'This is too high to be a real measurement. Enter 20 mm or less.'],
  ] as const)('refuses an impossible %s of %s', (field, value, message) => {
    expect(validateField(field, value)).toBe(message);
  });

  it('only warns about an unusual value: everything the model learned from is accepted', () => {
    for (const [field, limit] of Object.entries(PHYSICAL_LIMITS)) {
      const { min, max } = DEVELOPMENT_RANGES[field as keyof typeof PHYSICAL_LIMITS];
      expect([field, validateField(field as keyof typeof PHYSICAL_LIMITS, min), validateField(field as keyof typeof PHYSICAL_LIMITS, max), limit.max > max]).toEqual([field, null, null, true]);
    }
  });

  it('accepts exactly the contract codes for categorical inputs', () => {
    for (const option of CATEGORICAL_OPTIONS.cp) expect(validateField('cp', option.code)).toBeNull();
    expect(validateField('cp', 7)).toBe('Choose one of the listed options.');
    expect(validateField('sex', Number.NaN)).toBe('Choose one of the listed options.');
  });

  it('reports the first invalid field in step order', () => {
    const steps = [['age', 'sex'], ['trestbps', 'chol']] as const;
    expect(firstInvalid(steps, { ...TEST_PROFILE, chol: Number.NaN, age: 0 })?.field).toBe('age');
    expect(firstInvalid(steps, { ...TEST_PROFILE, chol: Number.NaN })).toMatchObject({ step: 1, field: 'chol' });
    expect(firstInvalid(steps, TEST_PROFILE)).toBeNull();
  });
});

describe('Assessment form', () => {
  beforeEach(() => jest.clearAllMocks());

  const continueButton = () => screen.getByRole('button', { name: /^Continue/ });

  it('keeps the person on the step and explains the problem when Continue is pressed with a missing value', async () => {
    render(<Page />);
    begin();
    fireEvent.click(continueButton());

    expect(stepEyebrow()).toMatch(/Question 1 of 9/);
    const message = (await screen.findAllByText('Enter a value.')).find((m) => m.id === 'age-error')!;
    expect(message).toHaveAttribute('role', 'alert');
    const age = screen.getByLabelText('Age');
    expect(age).toHaveAttribute('aria-invalid', 'true');
    expect(age.getAttribute('aria-describedby')).toContain('age-error');
    expect(screen.getByLabelText('Sex')).toHaveAttribute('aria-invalid', 'true');
  });

  it('clears the message once the value is corrected, then lets the person continue', () => {
    render(<Page />);
    begin();
    setField('sex', 1);
    const age = screen.getByLabelText('Age');
    fireEvent.change(age, { target: { value: '0' } });
    fireEvent.click(continueButton());
    expect(screen.getByText(/greater than 0/)).toBeInTheDocument();

    fireEvent.change(age, { target: { value: '54' } });
    expect(screen.queryByText(/greater than 0/)).toBeNull();
    expect(age).toHaveAttribute('aria-invalid', 'false');
    fireEvent.click(continueButton());
    expect(stepEyebrow()).toMatch(/Question 2 of 9/);
  });

  it('on submit, opens the step with the first problem, focuses it and sends nothing', async () => {
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => window.setTimeout(() => cb(0), 0));
    const { container } = render(<Page />);
    begin();
    fillAll({ ...TEST_PROFILE, chol: '' }); // chol is asked on guided question 3 (blood tests)
    openReview();

    await act(async () => {
      fireEvent.submit(container.querySelector('form') as HTMLFormElement);
    });

    expect(mockPredict).not.toHaveBeenCalled();
    expect(stepEyebrow()).toMatch(/Question 3 of 9/);
    const chol = document.getElementById('chol');
    expect(screen.getByText('Enter a value.')).toHaveAttribute('id', 'chol-error');
    await waitFor(() => expect(document.activeElement).toBe(chol));
    (window.requestAnimationFrame as jest.Mock).mockRestore?.();
  });

  it('rejects a categorical value outside the offered options', async () => {
    const { container } = render(<Page />);
    begin();
    fillAll();
    // Tamper with one choice card so it carries a code the contract does not offer, then choose it.
    choice('cp', 1)!.setAttribute('value', '9');
    setField('cp', '9'); // not an option: no valid code
    openReview();
    await act(async () => {
      fireEvent.submit(container.querySelector('form') as HTMLFormElement);
    });

    expect(mockPredict).not.toHaveBeenCalled();
    const cp = document.getElementById('cp');
    expect(screen.getByText('Choose one of the listed options.')).toHaveAttribute('id', 'cp-error');
    expect(cp).toHaveAttribute('aria-invalid', 'true');
  });

  it('lists missing values on the review and never sends an incomplete profile', async () => {
    const { container } = render(<Page />);
    begin();
    openReview();
    expect(screen.getByRole('status')).toHaveTextContent('13 of 13 inputs still need a value');
    expect(screen.getAllByText('Not entered')).toHaveLength(13);
    await act(async () => {
      fireEvent.submit(container.querySelector('form') as HTMLFormElement);
    });
    expect(mockPredict).not.toHaveBeenCalled();
    expect(stepEyebrow()).toMatch(/Question 1 of 9/);
  });

  it('submits once every step is valid', async () => {
    mockPredict.mockReturnValueOnce(new Promise(() => {}));
    render(<Page />);
    prepareReview();
    await act(async () => {
      fireEvent.click(confirmButton());
    });
    expect(mockPredict).toHaveBeenCalledTimes(1);
    expect(mockPredict.mock.calls[0][0]).toEqual(TEST_PROFILE);
    expect(document.querySelectorAll('[role="alert"].ax-field-error')).toHaveLength(0);
  });
});
