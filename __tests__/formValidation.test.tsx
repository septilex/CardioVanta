/**
 * Form validation for the multi-step assessment (src/lib/assessmentValidation.ts, src/app/assessment/page.tsx).
 *
 * The validator's rules come from the generated clinical contract; the API's Pydantic model stays authoritative.
 * Form-level tests submit with fireEvent.submit so they exercise CardioVanta's own validation layer directly (the
 * browser's native required/min/max checks remain a separate, earlier layer).
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import Page, { initialData } from '../src/app/assessment/page';
import { predict } from '../src/lib/api';
import { AGE_INPUT_LIMITS, firstInvalid, validateField, validateFields } from '../src/lib/assessmentValidation';
import { CATEGORICAL_OPTIONS } from '../src/types/generated-features';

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
  it('accepts the form defaults', () => {
    expect(validateFields(Object.keys(initialData) as (keyof typeof initialData)[], initialData)).toEqual({});
  });

  it.each([
    ['age', Number.NaN, 'Enter a value.'],
    ['chol', Number.POSITIVE_INFINITY, 'Enter a number.'],
    ['oldpeak', undefined, 'Enter a value.'],
  ] as const)('rejects a missing or non-finite %s', (field, value, message) => {
    expect(validateField(field, value)).toBe(message);
  });

  it('applies the age entry limit at its exact boundaries', () => {
    expect(validateField('age', AGE_INPUT_LIMITS.min)).toBeNull();
    expect(validateField('age', AGE_INPUT_LIMITS.max)).toBeNull();
    expect(validateField('age', AGE_INPUT_LIMITS.min - 1)).toMatch(/from 1 to 110/);
    expect(validateField('age', AGE_INPUT_LIMITS.max + 1)).toMatch(/from 1 to 110/);
  });

  it('does not invent clinical limits the contract does not have', () => {
    // Out-of-development-range values are accepted by the contract and flagged by the API, not rejected here.
    expect(validateField('chol', 900)).toBeNull();
    expect(validateField('trestbps', 40)).toBeNull();
  });

  it('accepts exactly the contract codes for categorical inputs', () => {
    for (const option of CATEGORICAL_OPTIONS.cp) expect(validateField('cp', option.code)).toBeNull();
    expect(validateField('cp', 7)).toBe('Choose one of the listed options.');
    expect(validateField('sex', Number.NaN)).toBe('Choose one of the listed options.');
  });

  it('reports the first invalid field in step order', () => {
    const steps = [['age', 'sex'], ['trestbps', 'chol']] as const;
    expect(firstInvalid(steps, { ...initialData, chol: Number.NaN, age: 0 })?.field).toBe('age');
    expect(firstInvalid(steps, { ...initialData, chol: Number.NaN })).toMatchObject({ step: 1, field: 'chol' });
    expect(firstInvalid(steps, initialData)).toBeNull();
  });
});

describe('Assessment form', () => {
  beforeEach(() => jest.clearAllMocks());

  const continueButton = () => screen.getByRole('button', { name: /Continue/i });
  const stepEyebrow = () => document.querySelector('.ax-card-step-eyebrow')?.textContent;

  it('keeps the person on the step and explains the problem when Continue is pressed with a missing value', async () => {
    render(<Page />);
    const age = screen.getByLabelText('Age') as HTMLInputElement;
    fireEvent.change(age, { target: { value: '' } });
    fireEvent.click(continueButton());

    expect(stepEyebrow()).toMatch(/STEP 01/);
    const message = await screen.findByText('Enter a value.');
    expect(message).toHaveAttribute('id', 'age-error');
    expect(message).toHaveAttribute('role', 'alert');
    expect(age).toHaveAttribute('aria-invalid', 'true');
    expect(age).toHaveAttribute('aria-describedby', 'age-error');
  });

  it('clears the message once the value is corrected, then lets the person continue', () => {
    render(<Page />);
    const age = screen.getByLabelText('Age') as HTMLInputElement;
    fireEvent.change(age, { target: { value: '0' } });
    fireEvent.click(continueButton());
    expect(screen.getByText(/from 1 to 110/)).toBeInTheDocument();

    fireEvent.change(age, { target: { value: '54' } });
    expect(screen.queryByText(/from 1 to 110/)).toBeNull();
    expect(age).toHaveAttribute('aria-invalid', 'false');
    fireEvent.click(continueButton());
    expect(stepEyebrow()).toMatch(/STEP 02/);
  });

  it('on submit, opens the step with the first problem, focuses it and sends nothing', async () => {
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { cb(0); return 0; });
    const { container } = render(<Page />);
    const chol = document.getElementById('chol') as HTMLInputElement;      // lives on step 2
    fireEvent.change(chol, { target: { value: '' } });

    await act(async () => { fireEvent.submit(container.querySelector('form') as HTMLFormElement); });

    expect(mockPredict).not.toHaveBeenCalled();
    expect(stepEyebrow()).toMatch(/STEP 02/);
    expect(screen.getByText('Enter a value.')).toHaveAttribute('id', 'chol-error');
    expect(document.activeElement).toBe(chol);
    (window.requestAnimationFrame as jest.Mock).mockRestore?.();
  });

  it('rejects a categorical value outside the offered options', async () => {
    const { container } = render(<Page />);
    const cp = document.getElementById('cp') as HTMLSelectElement;
    fireEvent.change(cp, { target: { value: '9' } });                    // not an option: no valid code
    await act(async () => { fireEvent.submit(container.querySelector('form') as HTMLFormElement); });

    expect(mockPredict).not.toHaveBeenCalled();
    expect(screen.getByText('Choose one of the listed options.')).toHaveAttribute('id', 'cp-error');
    expect(cp).toHaveAttribute('aria-invalid', 'true');
  });

  it('submits once every step is valid', async () => {
    mockPredict.mockReturnValueOnce(new Promise(() => {}));
    const { container } = render(<Page />);
    await act(async () => { fireEvent.submit(container.querySelector('form') as HTMLFormElement); });
    expect(mockPredict).toHaveBeenCalledTimes(1);
    expect(mockPredict.mock.calls[0][0]).toEqual(initialData);
    expect(document.querySelectorAll('[role="alert"].ax-field-error')).toHaveLength(0);
  });

  it('updates controlled number and select inputs through React state and resets to initialData', async () => {
    mockPredict.mockReturnValueOnce(new Promise(() => {}));
    const { container } = render(<Page />);
    const ageInput = document.getElementById('age') as HTMLInputElement;
    const sexSelect = document.getElementById('sex') as HTMLSelectElement;

    fireEvent.change(ageInput, { target: { value: '62' } });
    fireEvent.change(sexSelect, { target: { value: '0' } });
    expect(ageInput.value).toBe('62');
    expect(sexSelect.value).toBe('0');

    fireEvent.click(screen.getByRole('button', { name: /^Reset$/i }));
    expect(ageInput.value).toBe(String(initialData.age));
    expect(sexSelect.value).toBe(String(initialData.sex));

    await act(async () => { fireEvent.submit(container.querySelector('form') as HTMLFormElement); });
    expect(mockPredict.mock.calls[0][0]).toEqual(initialData);
  });
});
