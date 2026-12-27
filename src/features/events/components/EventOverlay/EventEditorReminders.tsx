import { Bell } from "lucide-react";

import type { Calendar } from "../../../calendars/calendar.types";
import type { EventFormValues } from "../../utils/eventForm";
import { describeReminderSource } from "../../utils/reminderSource";
import { ReminderFields } from "../ReminderFields/ReminderFields";
import { EventPropertyRow } from "./EventPropertyRow";

interface EventEditorRemindersProps {
  values: EventFormValues;
  calendar?: Calendar;
  disabled: boolean;
  inputLocked: boolean;
  onChange: (reminders: readonly number[]) => void;
}

export function EventEditorReminders({
  values,
  calendar,
  disabled,
  inputLocked,
  onChange,
}: EventEditorRemindersProps) {
  const source = describeReminderSource(calendar?.source, values.remindersSynced);

  return (
    <>
      <EventPropertyRow icon={Bell}>
        <ReminderFields
          key={String(values.allDay)}
          value={values.reminders}
          allDay={values.allDay}
          disabled={disabled}
          inputLocked={inputLocked}
          onChange={onChange}
        />
      </EventPropertyRow>
      {source && values.reminders.length > 0 && (
        <p className="m-0 pl-6 text-xs text-secondary">
          {values.remindersSynced ? `${source} Changes here stay on this Mac.` : source}
        </p>
      )}
    </>
  );
}
