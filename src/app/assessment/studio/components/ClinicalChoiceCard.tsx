/**
 * ClinicalChoiceCard: one selectable choice for a coded input, and ClinicalChoiceGroup, the radio group that holds
 * them. Each card is a real radio input (keyboard: Tab into the group, arrow keys between choices), so it behaves
 * exactly like the contract's option list: one code, chosen explicitly, nothing pre-selected.
 */
import type { ReactNode } from "react";

export interface ChoiceOption {
  code: number;
  /** The contract's display label. */
  label: string;
  /** The contract's clinical meaning, shown as the secondary line. */
  meaning: string | null;
}

interface CardProps {
  name: string;
  option: ChoiceOption;
  checked: boolean;
  onChoose: (code: number) => void;
  onFocus?: () => void;
  visual?: ReactNode;
}

export function ClinicalChoiceCard({ name, option, checked, onChoose, onFocus, visual }: CardProps) {
  const showMeaning = option.meaning && option.meaning.toLowerCase() !== option.label.toLowerCase();
  return (
    <label className="st-choice" data-checked={checked || undefined}>
      <input
        type="radio"
        className="st-choice-input"
        name={name}
        value={option.code}
        checked={checked}
        // The input's own value is read, as a <select> would be, so a tampered value reaches validation and is
        // rejected there instead of being silently replaced.
        onChange={(e) => onChoose(Number(e.currentTarget.value))}
        onFocus={onFocus}
      />
      {visual && (
        <span className="st-choice-visual" aria-hidden="true">
          {visual}
        </span>
      )}
      <span className="st-choice-text">
        <span className="st-choice-label">{option.label}</span>
        {showMeaning && <span className="st-choice-meaning">{option.meaning}</span>}
      </span>
      <span className="st-choice-check" aria-hidden="true" />
    </label>
  );
}

interface GroupProps {
  id: string;
  labelId: string;
  options: ChoiceOption[];
  value: number;
  onChoose: (code: number) => void;
  onFocus?: () => void;
  layout?: "pair" | "row" | "grid";
  ariaProps: Record<string, string | boolean>;
  visualFor?: (code: number) => ReactNode;
}

export function ClinicalChoiceGroup({ id, labelId, options, value, onChoose, onFocus, layout = "grid", ariaProps, visualFor }: GroupProps) {
  return (
    <div id={id} role="radiogroup" aria-labelledby={labelId} tabIndex={-1} className={`st-choices st-choices--${layout}`} {...ariaProps}>
      {options.map((option) => (
        <ClinicalChoiceCard
          key={option.code}
          name={id}
          option={option}
          checked={value === option.code}
          onChoose={onChoose}
          onFocus={onFocus}
          visual={visualFor?.(option.code)}
        />
      ))}
    </div>
  );
}
