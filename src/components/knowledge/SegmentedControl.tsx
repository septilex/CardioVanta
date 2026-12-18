"use client";

import { useId } from "react";

interface Props<T extends string> {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  /** buttons: separate outlined buttons. switch: two or three halves of one track. */
  variant?: "buttons" | "switch";
}

/** A one-of-many choice as toggle buttons; the chosen one is pressed. */
export function SegmentedControl<T extends string>({ label, options, value, onChange, variant = "buttons" }: Props<T>) {
  const labelId = useId();
  return (
    <div className="kc-control">
      <p id={labelId} className="kc-control-label">{label}</p>
      <div role="group" aria-labelledby={labelId} className={variant === "switch" ? "kc-seg kc-seg--switch" : "kc-seg"}>
        {options.map((option) => (
          <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
