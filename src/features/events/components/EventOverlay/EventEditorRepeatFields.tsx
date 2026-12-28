import { Repeat } from "lucide-react";

import { useDateFormat } from "../../../../app/preferences/useDateFormat";
import { useWeekStart } from "../../../../app/preferences/useWeekStart";
import { DatePicker, Input, Select } from "../../../../design-system/components";
import type { SelectItem } from "../../../../design-system/components";
import { getInputLockProps } from "../../../../design-system/utils/inputLock";
import type { Calendar } from "../../../calendars/calendar.types";
import type { RecurrenceEnd } from "../../event.types";
import type { EventFormValues } from "../../utils/eventForm";
import { describeRecurrence } from "../../utils/recurrenceDescription";
import { canCreateRecurrence, chooseRepeatPreset } from "../../utils/recurrenceForm";
import { repeatToConfig } from "../../utils/recurrenceFormConfig";
import type { RepeatFormValues, RepeatPreset } from "../../utils/recurrenceForm";
import { EventEditorRepeatCustom } from "./EventEditorRepeatCustom";
import { EventPropertyRow } from "./EventPropertyRow";

interface EventEditorRepeatFieldsProps {
  values: EventFormValues;
  calendars?: readonly Calendar[];
  note?: string;
  inputLocked: boolean;
  repeatRequired?: boolean;
  error?: string;
  onChange: (field: "repeat", value: RepeatFormValues) => void;
}

const PRESETS: readonly SelectItem<RepeatPreset>[] = [
  { value: "none", label: "Does not repeat" },
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
  { value: "monthly", label: "Every month" },
  { value: "yearly", label: "Every year" },
  { value: "custom", label: "Custom" },
];

const END_KINDS: readonly SelectItem<RecurrenceEnd["kind"]>[] = [
  { value: "never", label: "Never ends" },
  { value: "onDate", label: "Ends on date" },
  { value: "afterCount", label: "Ends after occurrences" },
];

function describe(repeat: RepeatFormValues, startDate: string): string | null {
  try {
    const config = repeatToConfig(repeat, startDate);

    return config && describeRecurrence(config, startDate);
  } catch {
    return null;
  }
}

export function EventEditorRepeatFields({
  values,
  calendars,
  note,
  inputLocked,
  repeatRequired = false,
  error = "",
  onChange: onChangeField,
}: EventEditorRepeatFieldsProps) {
  const { repeat, date: startDate } = values;
  const supported = canCreateRecurrence(calendars?.find((item) => item.id === values.calendarId));
  const onChange = (next: RepeatFormValues) => onChangeField("repeat", next);
  const dateFormat = useDateFormat();
  const weekStart = useWeekStart();
  const description = describe(repeat, startDate);
  const repeating = repeat.preset !== "none";

  if (!calendars) {
    return note ? <p className="m-0 pl-6 text-xs text-secondary">{note}</p> : null;
  }

  return (
    <>
      <EventPropertyRow icon={Repeat}>
        <div data-editor-field="repeat" className="min-w-0 flex-1">
          <Select
            label="Repeat"
            invalid={Boolean(error)}
            describedBy={error ? "event-repeat-error" : undefined}
            value={repeat.preset}
            options={repeatRequired ? PRESETS.slice(1) : PRESETS}
            disabled={!supported}
            className="w-full"
            onChange={(preset) => onChange(chooseRepeatPreset(repeat, preset, startDate))}
          />
        </div>
      </EventPropertyRow>

      {error && (
        <p id="event-repeat-error" className="m-0 pl-6 text-sm text-danger" role="alert">
          {error}
        </p>
      )}

      {!supported && !error && (
        <p className="m-0 pl-6 text-xs text-secondary">
          Repeating events are not available for this calendar.
        </p>
      )}

      {repeat.preset === "custom" && (
        <EventEditorRepeatCustom
          repeat={repeat}
          startDate={startDate}
          inputLocked={inputLocked}
          onChange={onChange}
        />
      )}

      {repeating && (
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 pl-6">
          <div data-editor-field="repeatEnd" className="min-w-0">
            <Select
              label="Repeat end"
              size="compact"
              value={repeat.endKind}
              options={END_KINDS}
              onChange={(endKind) => onChange({ ...repeat, endKind })}
            />
          </div>

          {repeat.endKind === "onDate" && (
            <DatePicker
              label="Repeat end date"
              dateFormat={dateFormat}
              weekStart={weekStart}
              value={repeat.endDate}
              minDate={startDate}
              inputLocked={inputLocked}
              openOnEnter={inputLocked}
              preserveDraftOnEscape
              onChange={(endDate) => onChange({ ...repeat, endDate })}
            />
          )}

          {repeat.endKind === "afterCount" && (
            <Input
              aria-label="Number of occurrences"
              className="w-20"
              inputMode="numeric"
              value={repeat.count}
              onChange={(event) =>
                !inputLocked && onChange({ ...repeat, count: event.target.value })
              }
              {...getInputLockProps(inputLocked)}
            />
          )}
        </div>
      )}

      {description && (
        <p className="m-0 pl-6 text-xs text-secondary" data-editor-field="repeatDescription">
          {description}
        </p>
      )}
    </>
  );
}
