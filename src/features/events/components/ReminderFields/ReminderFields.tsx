import { Plus, X } from "lucide-react";
import { useState } from "react";

import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import { Button, IconButton, Select } from "../../../../design-system/components";
import {
  ALL_DAY_REMINDERS,
  formatReminder,
  REMINDER_LIMITS,
  TIMED_REMINDERS,
} from "../../../../shared/reminders";
import { ReminderFieldsCustom } from "./ReminderFieldsCustom";

interface ReminderFieldsProps {
  value: readonly number[];
  allDay: boolean;
  disabled?: boolean;
  inputLocked?: boolean;
  onChange: (value: readonly number[]) => void;
}

const CUSTOM = "custom";

export function ReminderFields({
  value,
  allDay,
  disabled,
  inputLocked = false,
  onChange,
}: ReminderFieldsProps) {
  const { timeFormat } = usePreferences().preferences;
  const [customIndex, setCustomIndex] = useState<number | null>(null);
  const presets: readonly number[] = allDay ? ALL_DAY_REMINDERS : TIMED_REMINDERS;
  const suggestion = (allDay ? [-540, 900, 2340, 9540] : [10, 30, 60, 1440, 5, 15, 0]).find(
    (minutes) => !value.includes(minutes),
  );

  function getOptions(current: number) {
    const minutes = [...new Set([...presets, current])].sort((first, second) => first - second);

    return [
      ...minutes.map((item) => ({
        value: String(item),
        label: formatReminder(item, allDay, timeFormat),
        disabled: item !== current && value.includes(item),
      })),
      { value: CUSTOM, label: "Custom" },
    ];
  }

  function replace(index: number, minutes: number) {
    onChange(value.map((item, position) => (position === index ? minutes : item)));
  }

  function add() {
    if (suggestion !== undefined) onChange([...value, suggestion]);
  }

  function remove(index: number) {
    setCustomIndex(null);
    onChange(value.filter((_, position) => position !== index));
  }

  if (value.length === 0) {
    return (
      <Button size="compact" variant="quiet" disabled={disabled} onClick={add}>
        Add reminder
      </Button>
    );
  }

  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      {value.map((minutes, index) => (
        <div key={index} className="flex min-w-0 flex-wrap items-center gap-1">
          {customIndex === index ? (
            <ReminderFieldsCustom
              minutes={minutes}
              allDay={allDay}
              inputLocked={inputLocked}
              onChange={(next) => replace(index, next)}
            />
          ) : (
            <Select
              label={value.length > 1 ? `Reminder ${index + 1}` : "Reminder"}
              size="compact"
              value={String(minutes)}
              options={getOptions(minutes)}
              disabled={disabled}
              onChange={(next) =>
                next === CUSTOM ? setCustomIndex(index) : replace(index, Number(next))
              }
            />
          )}

          <IconButton
            icon={X}
            size="compact"
            aria-label={`Remove reminder: ${formatReminder(minutes, allDay, timeFormat)}`}
            title="Remove reminder"
            disabled={disabled}
            onClick={() => remove(index)}
          />

          {index === value.length - 1 && (
            <IconButton
              icon={Plus}
              size="compact"
              aria-label="Add reminder"
              title="Add reminder"
              disabled={
                disabled || suggestion === undefined || value.length >= REMINDER_LIMITS.count
              }
              onClick={add}
            />
          )}
        </div>
      ))}
    </div>
  );
}
