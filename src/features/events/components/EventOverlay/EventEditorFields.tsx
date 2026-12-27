import type { Ref } from "react";

import { AlignLeft, MapPin } from "lucide-react";

import { Switch } from "../../../../design-system/components";
import type { Calendar } from "../../../calendars/calendar.types";
import { getInputLockProps } from "../../../../design-system/utils/inputLock";
import type { EventEditorErrorField } from "../../eventEditor.types";
import { EventEditorScheduleFields } from "./EventEditorScheduleFields";
import { EventEditorReminders } from "./EventEditorReminders";
import { EventEditorRepeatFields } from "./EventEditorRepeatFields";
import { EventEditorCalendarField } from "./EventEditorCalendarField";
import type { EventFormValues } from "../../utils/eventForm";

import { EVENT_LIMITS } from "../../utils/eventValidation";

import { EventPropertyRow } from "./EventPropertyRow";

interface EventEditorFieldsProps {
  values: EventFormValues;
  titleRef: Ref<HTMLInputElement>;
  titleRequired?: boolean;
  error: string;
  errorField?: EventEditorErrorField;
  disabled: boolean;
  calendars: readonly Calendar[];
  calendarDisabled: boolean;
  movingFrom?: Calendar;
  repeatCalendars?: readonly Calendar[];
  repeatNote?: string;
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
  titleRequired = true,
  error,
  errorField = "date",
  disabled,
  calendars,
  calendarDisabled,
  movingFrom,
  repeatCalendars,
  repeatNote,
  occurrence = false,
  onChange,
  onToggleAllDay,
  onStartChange,
  inputLocked = false,
  showVimHints = false,
}: EventEditorFieldsProps) {
  return (
    <fieldset
      className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0 disabled:opacity-60"
      disabled={disabled}
    >
      <input
        data-editor-field="title"
        id="event-title"
        ref={titleRef}
        className="ds-field mb-1 min-h-control-touch w-full min-w-0 px-2.5 text-lg font-medium placeholder:text-tertiary"
        aria-label="Event title"
        aria-invalid={errorField === "title" || undefined}
        aria-describedby={errorField === "title" ? "event-title-error" : undefined}
        value={values.title}
        placeholder="Event title"
        maxLength={EVENT_LIMITS.title}
        required={titleRequired}
        onChange={(event) => {
          if (inputLocked) return;
          onChange("title", event.target.value);
        }}
        {...getInputLockProps(inputLocked)}
      />
      {error && errorField === "title" && (
        <p id="event-title-error" className="m-0 pl-1 text-sm text-danger" role="alert">
          {error}
        </p>
      )}

      <EventEditorCalendarField
        calendars={calendars}
        value={values.calendarId}
        movingFrom={movingFrom}
        disabled={disabled || calendarDisabled}
        onChange={(calendarId) => onChange("calendarId", calendarId)}
      />

      <EventEditorScheduleFields
        values={values}
        error={errorField === "date" ? error : ""}
        inputLocked={inputLocked}
        onChange={onChange}
        onStartChange={onStartChange}
      />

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
        note={repeatNote}
        repeatRequired={occurrence}
        inputLocked={inputLocked}
        onChange={onChange}
        error={errorField === "repeat" ? error : ""}
      />

      <EventEditorReminders
        values={values}
        calendar={calendars.find((item) => item.id === values.calendarId)}
        disabled={disabled}
        inputLocked={inputLocked}
        onChange={(reminders) => onChange("reminders", reminders)}
      />

      <EventPropertyRow icon={MapPin}>
        <input
          data-editor-field="location"
          id="event-location"
          className={TEXT_FIELD_CLASS}
          data-field-variant="inline"
          aria-label="Location"
          aria-invalid={errorField === "location" || undefined}
          aria-describedby={errorField === "location" ? "event-location-error" : undefined}
          value={values.location}
          placeholder="Add location"
          maxLength={EVENT_LIMITS.location}
          onChange={(event) => !inputLocked && onChange("location", event.target.value)}
          {...getInputLockProps(inputLocked)}
        />
        {error && errorField === "location" && (
          <p id="event-location-error" className="m-0 text-sm text-danger" role="alert">
            {error}
          </p>
        )}
      </EventPropertyRow>

      <EventPropertyRow icon={AlignLeft}>
        <textarea
          data-editor-field="description"
          id="event-description"
          className={`${TEXT_FIELD_CLASS} min-h-12 resize-y py-2`}
          data-field-variant="inline"
          aria-label="Description"
          aria-invalid={errorField === "description" || undefined}
          aria-describedby={errorField === "description" ? "event-description-error" : undefined}
          value={values.description}
          placeholder="Add description"
          maxLength={EVENT_LIMITS.description}
          onChange={(event) => !inputLocked && onChange("description", event.target.value)}
          {...getInputLockProps(inputLocked)}
        />
        {error && errorField === "description" && (
          <p id="event-description-error" className="m-0 text-sm text-danger" role="alert">
            {error}
          </p>
        )}
      </EventPropertyRow>

      {error && errorField === "form" && (
        <p className="m-0 pl-6 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}
