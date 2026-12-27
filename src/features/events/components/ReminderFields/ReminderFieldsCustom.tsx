import { useState } from "react";

import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { Input, Select } from "../../../../design-system/components";
import { getInputLockProps } from "../../../../design-system/utils/inputLock";
import { formatClockMinute } from "../../../../shared/formatters";
import { isReminder, splitDuration } from "../../../../shared/reminders";

interface ReminderFieldsCustomProps {
  minutes: number;
  allDay: boolean;
  inputLocked: boolean;
  onChange: (minutes: number) => void;
}

const MORNING = 540;
const UNITS = [
  { value: "1", label: "minutes" },
  { value: "60", label: "hours" },
  { value: "1440", label: "days" },
  { value: "10080", label: "weeks" },
];

export function ReminderFieldsCustom({
  minutes,
  allDay,
  inputLocked,
  onChange,
}: ReminderFieldsCustomProps) {
  const { timeFormat } = usePreferences().preferences;
  const offset = allDay ? MORNING : 0;
  const initial = splitDuration(Math.max(allDay ? 1440 : 0, minutes + offset));
  const [amount, setAmount] = useState(String(initial.amount));
  const [unit, setUnit] = useState(String(initial.unit.minutes));
  const next = /^\d{1,5}$/.test(amount) ? Number(amount) * Number(unit) - offset : NaN;
  const invalid = !isReminder(next);

  function change(nextAmount: string, nextUnit: string) {
    setAmount(nextAmount);
    setUnit(nextUnit);

    const changed = Number(nextAmount) * Number(nextUnit) - offset;

    if (/^\d{1,5}$/.test(nextAmount) && isReminder(changed)) onChange(changed);
  }

  return (
    <>
      <Input
        autoFocus
        aria-label="Reminder lead time"
        aria-invalid={invalid || undefined}
        title={invalid ? "Choose up to 4 weeks before the event." : undefined}
        className="w-14"
        inputMode="numeric"
        value={amount}
        onChange={(event) => !inputLocked && change(event.target.value, unit)}
        onBlur={() => {
          if (!invalid) return;
          setAmount(String(initial.amount));
          setUnit(String(initial.unit.minutes));
        }}
        {...getInputLockProps(inputLocked)}
      />
      <Select
        label="Reminder unit"
        size="compact"
        value={unit}
        options={allDay ? UNITS.slice(2) : UNITS}
        onChange={(value) => change(amount, value)}
      />
      <span className="text-sm text-secondary">
        {allDay ? `before at ${formatClockMinute(MORNING, timeFormat)}` : "before"}
      </span>
    </>
  );
}
