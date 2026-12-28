import { useId } from "react";

import { Checkbox } from "../../../design-system/components";

interface CalendarAccessNotifyProps {
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}

export function CalendarAccessNotify({ checked, disabled, onChange }: CalendarAccessNotifyProps) {
  const id = useId();

  return (
    <div className="flex items-center gap-2">
      <Checkbox
        id={id}
        aria-label="Email people when their access changes"
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onChange(next === true)}
      />
      <label htmlFor={id} className="cursor-pointer">
        Email people when their access changes
      </label>
    </div>
  );
}
