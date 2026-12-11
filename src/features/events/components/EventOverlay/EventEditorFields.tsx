import type { Ref } from "react";

import { AlignLeft, CalendarDays, Clock, MapPin } from "lucide-react";

import { useTimeFormat } from "../../../../app/preferences/useTimeFormat";
import { useDateFormat } from "../../../../app/preferences/useDateFormat";
import { useWeekStart } from "../../../../app/preferences/useWeekStart";
import { DatePicker, Switch, TimePicker } from "../../../../design-system/components";
import type { Calendar } from "../../../calendars/calendar.types";
import { getInputLockProps } from "../../../../design-system/utils/inputLock";
import { EventEditorRepeatFields } from "./EventEditorRepeatFields";
import { EventEditorCalendarField } from "./EventEditorCalendarField";
import type { EventFormValues } from "../../utils/eventForm";

import { EVENT_LIMITS } from "../../utils/eventValidation";

import { EventPropertyRow } from "./EventPropertyRow";

interface EventEditorFieldsProps {
  values: EventFormValues;
  titleRef: Ref<HTMLInputElement>;
  error: string;
  disabled: boolean;
  calendars: readonly Calendar[];
  calendarDisabled: boolean;
  repeatCalendars?: readonly Calendar[];
  occurrence?: boolean;
  onChange: <K extends keyof EventFormValues>(field: K, value: EventFormValues[K]) => void;
  onToggleAllDay: () => void;
  onStartChange: (date: string, time: string) => void;
  inputLocked?: boolean;
  showVimHints?: boolean;
}

const TEXT_FIELD_CLASS =
  "ds-field min-h-control-regular w-full min-w-0 px-2 text-sm placeholder:text-tertiary pointer-coarse:min-h-control-touch pointer-coarse:text-base";

export function EventEditorFields({
  values,
  titleRef,
  error,
  disabled,
  calendars,
  calendarDisabled,
  repeatCalendars,
  occurrence = false,
  onChange,
  onToggleAllDay,
  onStartChange,
  inputLocked = false,
  showVimHints = false,
}: EventEditorFieldsProps) {
  const timeFormat = useTimeFormat();
  const dateFormat = useDateFormat();
  const weekStart = useWeekStart();
  const pickerLock = { inputLocked, openOnEnter: inputLocked, preserveDraftOnEscape: true };

  return (
    <fieldset
      className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0 disabled:opacity-60"
      disabled={disabled}
    >
      <input
        data-editor-field="title"
        ref={titleRef}
        className="ds-field mb-1 min-h-control-touch w-full min-w-0 px-2.5 text-lg font-medium placeholder:text-tertiary"
        aria-label="Event title"
        value={values.title}
        placeholder="Event title"
        maxLength={EVENT_LIMITS.title}
        required
        onChange={(event) => {
          if (inputLocked) return;
          onChange("title", event.target.value);
        }}
        {...getInputLockProps(inputLocked)}
      />

      <EventPropertyRow icon={CalendarDays}>
        <div data-editor-field="calendar" className="min-w-0 flex-1">
          <EventEditorCalendarField
            calendars={calendars}
            value={values.calendarId}
            disabled={disabled || calendarDisabled}
            onChange={(calendarId) => onChange("calendarId", calendarId)}
          />
        </div>
      </EventPropertyRow>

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

      <div className="flex min-h-control-regular items-center justify-between gap-3 pl-6 text-sm pointer-coarse:min-h-control-touch">
        <div className="flex items-center gap-2">
          <span>All day</span>

          {showVimHints && (
            <kbd
              className="font-mono text-xs text-tertiary pointer-coarse:hidden"
              title="Normal mode: ga"
              aria-hidden="true"
            >
              ga
            </kbd>
          )}
        </div>

        <Switch
          data-editor-field="allDay"
          aria-label="All day"
          checked={values.allDay}
          disabled={occurrence}
          onCheckedChange={onToggleAllDay}
        />
      </div>

      <EventEditorRepeatFields
        values={values}
        calendars={repeatCalendars}
        repeatRequired={occurrence}
        inputLocked={inputLocked}
        onChange={onChange}
      />

      <EventPropertyRow icon={MapPin}>
        <input
          data-editor-field="location"
          className={TEXT_FIELD_CLASS}
          data-field-variant="inline"
          aria-label="Location"
          value={values.location}
          placeholder="Add location"
          maxLength={EVENT_LIMITS.location}
          onChange={(event) => !inputLocked && onChange("location", event.target.value)}
          {...getInputLockProps(inputLocked)}
        />
      </EventPropertyRow>

      <EventPropertyRow icon={AlignLeft}>
        <textarea
          data-editor-field="description"
          className={`${TEXT_FIELD_CLASS} min-h-12 resize-y py-2`}
          data-field-variant="inline"
          aria-label="Description"
          value={values.description}
          placeholder="Add description"
          maxLength={EVENT_LIMITS.description}
          onChange={(event) => !inputLocked && onChange("description", event.target.value)}
          {...getInputLockProps(inputLocked)}
        />
      </EventPropertyRow>
    </fieldset>
  );
}
