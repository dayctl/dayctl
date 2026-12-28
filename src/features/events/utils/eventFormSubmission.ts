import { isCalendarDate } from "../../../shared/calendarDate";
import type { CreateEventInput, CreateSeriesInput } from "../event.types";
import { errorMessage } from "./errorMessage";
import { addCalendarDays, localDateTimeToIso } from "./eventDate";
import type { EventFormValues } from "./eventForm";
import { EventFieldValidationError, validateEvent } from "./eventValidation";
import type { EventTextRules } from "./eventValidation";
import { repeatToConfig } from "./recurrenceFormConfig";

export function formToEvent(form: EventFormValues, rules?: EventTextRules): CreateEventInput {
  const content = {
    calendarId: form.calendarId,
    title: form.title,
    location: form.location,
    description: form.description,
  };

  if (!isCalendarDate(form.date) || !isCalendarDate(form.endDate)) {
    throw new EventFieldValidationError("Enter a valid date.", "date");
  }

  if (form.endDate < form.date) {
    throw new EventFieldValidationError("End date cannot be before start date.", "date");
  }

  if (form.allDay) {
    const range = { startsAt: form.date, endsAt: addCalendarDays(form.endDate, 1) };

    return validateEvent({ ...content, allDay: true, ...range }, rules);
  }

  const startsAt = localDateTimeToIso(form.date, form.startTime);
  const endsAt = localDateTimeToIso(form.endDate, form.endTime);

  return validateEvent({ ...content, startsAt, endsAt }, rules);
}

export class RepeatError extends Error {}

function readRepeat(form: EventFormValues) {
  try {
    return repeatToConfig(form.repeat, form.date);
  } catch (error) {
    throw new RepeatError(errorMessage(error, "Check how the event repeats."));
  }
}

export function formToSubmission(
  form: EventFormValues,
  timeZone: string,
  seriesAllowed: boolean,
  rules?: EventTextRules,
): { input: CreateEventInput; series: CreateSeriesInput | null } {
  const input = formToEvent(form, rules);
  const recurrence = readRepeat(form);

  if (!recurrence) return { input, series: null };

  if (!seriesAllowed) {
    throw new RepeatError("Repeating events are not available for this calendar.");
  }

  return {
    input,
    series: { event: { ...input, calendarId: form.calendarId }, timeZone, recurrence },
  };
}

export function isInstant(form: EventFormValues | null): boolean {
  return (
    form !== null && !form.allDay && form.date === form.endDate && form.startTime === form.endTime
  );
}
