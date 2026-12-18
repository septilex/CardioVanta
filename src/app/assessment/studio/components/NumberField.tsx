/**
 * NumberField: a plain typed measurement with its unit beside it. It shows exactly the value held by the form: a
 * labelled synthetic sample value, the person's own entry, or nothing in a blank assessment. It never steps, rounds
 * or guesses a value.
 */
import type { ChangeEvent } from "react";

interface Props {
  id: string;
  value: number;
  unit: string | null;
  min?: number;
  onValue: (value: number) => void;
  ariaProps: Record<string, string | boolean>;
}

export function NumberField({ id, value, unit, min, onValue, ariaProps }: Props) {
  const empty = !Number.isFinite(value);
  const onInput = (e: ChangeEvent<HTMLInputElement>) => onValue(e.target.value === "" ? Number.NaN : parseFloat(e.target.value));
  return (
    <div className="as-number">
      <input
        className="as-number-input"
        type="number"
        inputMode="decimal"
        id={id}
        name={id}
        value={empty ? "" : value}
        onChange={onInput}
        required
        min={min}
        step="any"
        autoComplete="off"
        {...ariaProps}
      />
      {unit && (
        <span className="as-number-unit" id={`${id}-unit`}>
          {unit}
        </span>
      )}
    </div>
  );
}
