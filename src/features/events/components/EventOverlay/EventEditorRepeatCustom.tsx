import { Button, Input, Select } from "../../../../design-system/components";
import type { SelectItem } from "../../../../design-system/components";
import { getInputLockProps } from "../../../../design-system/utils/inputLock";
import type { RecurrenceFrequency, RecurrenceWeekday } from "../../event.types";
import { weekdayName } from "../../utils/recurrenceDescription";
import { monthlyChoices, weekdayPosition, WEEKDAYS } from "../../utils/recurrenceForm";
import type { MonthlyChoice, RepeatFormValues } from "../../utils/recurrenceForm";
import { calendarDateToLocalDate } from "../../../../shared/calendarDate";

interface EventEditorRepeatCustomProps {
  repeat: RepeatFormValues;
  startDate: string;
  inputLocked: boolean;
  onChange: (repeat: RepeatFormValues) => void;
}

const FREQUENCIES: readonly RecurrenceFrequency[] = ["daily", "weekly", "monthly", "yearly"];
const UNITS: Record<RecurrenceFrequency, string> = {
  daily: "day",
  weekly: "week",
  monthly: "month",
  yearly: "year",
};
const ORDINALS = ["", "first", "second", "third", "fourth"];

function monthlyLabel(choice: MonthlyChoice, startDate: string): string {
  const day = calendarDateToLocalDate(startDate);
  const weekday = weekdayName(WEEKDAYS[(day.getDay() + 6) % 7]);

  if (choice === "dayOfMonth") return `On day ${day.getDate()}`;
  if (choice === "lastWeekday") return `On the last ${weekday}`;

  return `On the ${ORDINALS[weekdayPosition(startDate).nth]} ${weekday}`;
}

export function EventEditorRepeatCustom({
  repeat,
  startDate,
  inputLocked,
  onChange,
}: EventEditorRepeatCustomProps) {
  const plural = repeat.interval.trim() === "1" ? "" : "s";
  const frequencies: SelectItem<RecurrenceFrequency>[] = FREQUENCIES.map((value) => ({
    value,
    label: `${UNITS[value]}${plural}`,
  }));
  const monthly: SelectItem<MonthlyChoice>[] = monthlyChoices(startDate).map((value) => ({
    value,
    label: monthlyLabel(value, startDate),
  }));

  function toggle(weekday: RecurrenceWeekday) {
    const chosen = repeat.weekdays.includes(weekday)
      ? repeat.weekdays.filter((item) => item !== weekday)
      : [...repeat.weekdays, weekday];

    onChange({ ...repeat, weekdays: chosen });
  }

  return (
    <div className="flex min-w-0 flex-col gap-1.5 pl-6">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm">
        <span>Every</span>
        <Input
          aria-label="Repeat interval"
          className="w-16"
          inputMode="numeric"
          data-editor-field="repeatInterval"
          value={repeat.interval}
          onChange={(event) =>
            !inputLocked && onChange({ ...repeat, interval: event.target.value })
          }
          {...getInputLockProps(inputLocked)}
        />
        <Select
          label="Repeat frequency"
          size="compact"
          value={repeat.frequency}
          options={frequencies}
          onChange={(frequency) => onChange({ ...repeat, frequency })}
        />
      </div>

      {repeat.frequency === "weekly" && (
        <div className="flex flex-wrap gap-1" role="group" aria-label="Repeat on">
          {WEEKDAYS.map((weekday) => (
            <Button
              key={weekday}
              size="compact"
              variant={repeat.weekdays.includes(weekday) ? "accent" : "neutral"}
              aria-pressed={repeat.weekdays.includes(weekday)}
              aria-label={weekdayName(weekday)}
              title={weekdayName(weekday)}
              onClick={() => toggle(weekday)}
            >
              {weekdayName(weekday).slice(0, 1).toUpperCase()}
            </Button>
          ))}
        </div>
      )}

      {repeat.frequency === "monthly" && (
        <Select
          label="Monthly pattern"
          size="compact"
          value={repeat.monthlyChoice}
          options={monthly}
          onChange={(monthlyChoice) => onChange({ ...repeat, monthlyChoice })}
        />
      )}
    </div>
  );
}
