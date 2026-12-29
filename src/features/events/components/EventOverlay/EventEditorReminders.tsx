import { Bell } from "lucide-react";
import { PropertyRow } from "../../../../design-system/components";

import type { Calendar } from "../../../calendars/calendar.types";
import type { EventFormValues } from "../../utils/eventForm";
import { describeReminderSource } from "../../utils/reminderSource";
import { ReminderFields } from "../ReminderFields/ReminderFields";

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
      <PropertyRow icon={Bell}>
        <ReminderFields
          key={String(values.allDay)}
          value={values.reminders}
          allDay={values.allDay}
          disabled={disabled}
          inputLocked={inputLocked}
          onChange={onChange}
        />
      </PropertyRow>
      {source && values.reminders.length > 0 && (
        <p className="m-0 pl-6 text-xs text-secondary">
          {values.remindersSynced ? `${source} Changes here stay on this Mac.` : source}
        </p>
      )}
    </>
  );
}
