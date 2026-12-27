import { areRemindersEqual, normalizeReminders } from "../../../shared/reminders";
import type { ReminderChange } from "../event.types";
import type { EventFormValues } from "./eventForm";
import { areEventFormValuesEqual } from "./eventFormEquality";

export interface ReminderDefaults {
  timed: readonly number[];
  allDay: readonly number[];
}

export function getDefaultReminders(defaults: ReminderDefaults, allDay: boolean) {
  return allDay ? defaults.allDay : defaults.timed;
}

export function toggleAllDay(
  values: EventFormValues,
  defaults: ReminderDefaults | null,
): EventFormValues {
  const allDay = !values.allDay;
  const untouched =
    defaults && areRemindersEqual(values.reminders, getDefaultReminders(defaults, values.allDay));

  return {
    ...values,
    allDay,
    reminders: untouched ? getDefaultReminders(defaults, allDay) : values.reminders,
  };
}

export function getReminderChange(
  values: EventFormValues,
  baseline: EventFormValues | null,
): ReminderChange | undefined {
  const minutes = normalizeReminders(values.reminders);

  if (!baseline) return { minutes };
  if (areRemindersEqual(minutes, baseline.reminders)) return undefined;

  return {
    minutes,
    remindersOnly: areEventFormValuesEqual({ ...values, reminders: baseline.reminders }, baseline),
  };
}
