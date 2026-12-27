import { NavigationIndicator } from "./NavigationIndicator";

export interface SegmentedControlOption<Value extends string> {
  value: Value;
  label: string;
  hint?: string;
}

interface SegmentedControlProps<Value extends string> {
  label: string;
  value: Value;
  options: readonly SegmentedControlOption<Value>[];
  onChange: (value: Value) => void;
}

export function SegmentedControl<Value extends string>({
  label,
  value,
  options,
  onChange,
}: SegmentedControlProps<Value>) {
  return (
    <div className="ds-segmented" role="group" aria-label={label}>
      <NavigationIndicator active={value} className="ds-segmented__indicator" />
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="ds-segmented__option"
          data-navigation-id={option.value}
          aria-pressed={option.value === value}
          title={option.hint ? `${option.label} (${option.hint})` : undefined}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
