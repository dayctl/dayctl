import { CalendarDays, Clock } from "lucide-react";

import { useDateFormat } from "../../../../app/preferences/useDateFormat";
import { useTimeFormat } from "../../../../app/preferences/useTimeFormat";
import { useWeekStart } from "../../../../app/preferences/useWeekStart";
import { DatePicker, TimePicker } from "../../../../design-system/components";
import type { EventFormValues } from "../../utils/eventForm";
import { EventPropertyRow } from "./EventPropertyRow";

interface EventEditorScheduleFieldsProps {
  values: EventFormValues;
  error: string;
  inputLocked: boolean;
  onChange: <K extends keyof EventFormValues>(field: K, value: EventFormValues[K]) => void;
  onStartChange: (date: string, time: string) => void;
}

export function EventEditorScheduleFields({
  values,
  error,
  inputLocked,
  onChange,
  onStartChange,
}: EventEditorScheduleFieldsProps) {
  const timeFormat = useTimeFormat();
  const dateFormat = useDateFormat();
  const weekStart = useWeekStart();
  const pickerLock = { inputLocked, openOnEnter: inputLocked, preserveDraftOnEscape: true };

  return (
    <>
      {!values.allDay && (
        <EventPropertyRow icon={Clock}>
          <div data-editor-field="startTime" className="min-w-0">
            <TimePicker
              label="Starts time"
              format={timeFormat}
              value={values.startTime}
              invalid={Boolean(error)}
              onChange={(time) => onStartChange(values.date, time)}
              {...pickerLock}
            />
          </div>

          <span className="text-tertiary" aria-hidden="true">
            →
          </span>
          <div data-editor-field="endTime" className="min-w-0">
            <TimePicker
              label="Ends time"
              format={timeFormat}
              value={values.endTime}
              invalid={Boolean(error)}
              onChange={(time) => onChange("endTime", time)}
              {...pickerLock}
            />
          </div>
        </EventPropertyRow>
      )}

      <EventPropertyRow icon={CalendarDays}>
        <div data-editor-field="startDate" className="min-w-0">
          <DatePicker
            label="Starts date"
            dateFormat={dateFormat}
            weekStart={weekStart}
            value={values.date}
            invalid={Boolean(error)}
            errorMessage={error}
            onChange={(date) => onStartChange(date, values.startTime)}
            {...pickerLock}
          />
        </div>
        <span className="text-tertiary" aria-hidden="true">
          →
        </span>
        <div data-editor-field="endDate" className="min-w-0">
          <DatePicker
            label="Ends date"
            dateFormat={dateFormat}
            weekStart={weekStart}
            value={values.endDate}
            minDate={values.date}
            invalid={Boolean(error)}
            errorMessage={error}
            onChange={(date) => onChange("endDate", date)}
            {...pickerLock}
          />
        </div>
      </EventPropertyRow>

      {error && (
        <p className="m-0 pl-6 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
