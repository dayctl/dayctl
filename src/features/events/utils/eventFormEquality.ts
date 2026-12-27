import { areRemindersEqual } from "../../../shared/reminders";
import type { EventFormValues } from "./eventForm";

export function areEventFormValuesEqual(left: EventFormValues, right: EventFormValues): boolean {
  return (
    left.calendarId === right.calendarId &&
    left.title === right.title &&
    left.allDay === right.allDay &&
    left.date === right.date &&
    left.startTime === right.startTime &&
    left.endDate === right.endDate &&
    left.endTime === right.endTime &&
    left.location === right.location &&
    left.description === right.description &&
    left.repeat === right.repeat &&
    areRemindersEqual(left.reminders, right.reminders)
  );
}
