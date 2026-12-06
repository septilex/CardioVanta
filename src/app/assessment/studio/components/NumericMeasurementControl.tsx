/**
 * NumericMeasurementControl: a large typed readout with unit, step buttons and an optional synchronised slider.
 *
 * - The typed input is the source of truth and accepts any finite value the contract accepts.
 * - The step buttons adjust an existing value only. They stay disabled while the field is empty, so pressing "+"
 *   can never invent a starting measurement.
 * - MeasurementSlider spans the contract's development-data range, not a clinical reference range. Values outside it
 *   can still be typed; the slider then rests at its nearest end and says so.
 */
import type { ChangeEvent } from "react";
import { MeasurementSlider } from "./MeasurementSlider";

interface Props {
  id: string;
  label: string;
  value: number;
  unit: string | null;
  step: number;
  min?: number;
  range: { min: number; max: number } | null;
  onValue: (value: number) => void;
  onFocus?: () => void;
  ariaProps: Record<string, string | boolean>;
  placeholder?: string;
  size?: "hero" | "standard";
}

const decimals = (step: number) => (String(step).split(".")[1] ?? "").length;

export function NumericMeasurementControl({ id, label, value, unit, step, min, range, onValue, onFocus, ariaProps, placeholder = "—", size = "standard" }: Props) {
  const empty = !Number.isFinite(value);

  const onInput = (e: ChangeEvent<HTMLInputElement>) => onValue(e.target.value === "" ? Number.NaN : parseFloat(e.target.value));
  const nudge = (direction: 1 | -1) => {
    if (empty) return;
    const next = Number((value + direction * step).toFixed(decimals(step)));
    if (min !== undefined && next <= min) return;
    onValue(next);
  };

  return (
    <div className={`st-numeric st-numeric--${size}`} data-empty={empty || undefined}>
      <div className="st-numeric-row">
        <button type="button" className="st-step-btn" onClick={() => nudge(-1)} disabled={empty} aria-label={`Decrease ${label} by ${step}`}>
          −
        </button>
        <div className="st-numeric-field">
          <input
            className="st-numeric-input"
            type="number"
            inputMode="decimal"
            id={id}
            name={id}
            value={empty ? "" : value}
            onChange={onInput}
            onFocus={onFocus}
            required
            min={min}
            step="any"
            placeholder={placeholder}
            {...ariaProps}
          />
          {unit && <span className="st-numeric-unit">{unit}</span>}
        </div>
        <button type="button" className="st-step-btn" onClick={() => nudge(1)} disabled={empty} aria-label={`Increase ${label} by ${step}`}>
          +
        </button>
      </div>
      {empty && <p className="st-numeric-hint">Type the measured value. The buttons and slider adjust it once entered.</p>}
      {range && <MeasurementSlider id={`${id}-slider`} label={label} value={value} min={range.min} max={range.max} step={step} unit={unit} onValue={onValue} onFocus={onFocus} />}
    </div>
  );
}
