import type { CalendarEvent, CreateEventInput, CreateSeriesInput } from "../event.types";

import type { EventDraft } from "../eventOverlay.types";

import { calendarDateToLocalDate, getDateKey, isCalendarDate } from "../../../shared/calendarDate";
import { addCalendarDays, calendarDaysBetween, localDateTimeToIso } from "./eventDate";

import { formatMinute } from "../../../shared/formatters";
import { validateEvent } from "./eventValidation";
import { DEFAULT_REPEAT, configToRepeat, normalizeRepeat, repeatToConfig } from "./recurrenceForm";
import type { RepeatFormValues } from "./recurrenceForm";

export interface EventFormValues {
  calendarId: string;
  title: string;
  allDay: boolean;
  date: string;
  startTime: string;
  endDate: string;
  endTime: string;
  location: string;
  description: string;
  repeat: RepeatFormValues;
}

export function createEventDraft(date: Date, startMinute = 540, durationMinutes = 60): EventDraft {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);

  const normalizedStart = Number.isFinite(startMinute)
    ? Math.max(0, Math.min(1439, Math.floor(startMinute)))
    : 540;
  const endMinute = normalizedStart + durationMinutes;
  const dateKey = getDateKey(day);

  return {
    date: day,
    endDate: calendarDateToLocalDate(addCalendarDays(dateKey, Math.floor(endMinute / 1440))),
    startTime: formatMinute(normalizedStart),
    endTime: formatMinute(endMinute % 1440),
  };
}

export function formatTimeInput(date: Date): string {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");

  return `${hours}:${minutes}`;
}

export function draftToForm(draft: EventDraft): EventFormValues {
  const date = getDateKey(draft.date);

  return {
    title: draft.title ?? "",
    calendarId: "local-personal",
    allDay: draft.allDay ?? false,
    date,
    startTime: draft.startTime,
    endDate: getDateKey(draft.endDate),
    endTime: draft.endTime,
    location: draft.location ?? "",
    description: draft.description ?? "",
    repeat: DEFAULT_REPEAT,
  };
}

function repeatOf(event: CalendarEvent, date: string): RepeatFormValues {
  const config = event.occurrence?.recurrence;

  return config ? configToRepeat(config, date) : DEFAULT_REPEAT;
}

export function eventToForm(event: CalendarEvent): EventFormValues {
  const content = {
    calendarId: event.calendarId ?? "local-personal",
    title: event.title,
    location: event.location ?? "",
    description: event.description ?? "",
  };

  if (event.allDay) {
    return {
      ...content,
      repeat: repeatOf(event, event.startsAt),
      allDay: true,
      date: event.startsAt,
      startTime: "09:00",
      endDate: addCalendarDays(event.endsAt, -1),
      endTime: "10:00",
    };
  }

  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);

  return {
    ...content,
    repeat: repeatOf(event, getDateKey(start)),
    allDay: false,
    date: getDateKey(start),
    startTime: formatTimeInput(start),
    endDate: getDateKey(end),
    endTime: formatTimeInput(end),
  };
}

export function persistedFormValues(
  saved: CalendarEvent,
  entered: EventFormValues,
): EventFormValues {
  const persisted = eventToForm(saved);

  return persisted.allDay && entered.allDay
    ? { ...persisted, startTime: entered.startTime, endTime: entered.endTime }
    : persisted;
}

export function moveFormStart(
  values: EventFormValues,
  date: string,
  startTime: string,
): EventFormValues {
  const moved = shiftFormStart(values, date, startTime);

  return { ...moved, repeat: normalizeRepeat(moved.repeat, values.date, moved.date) };
}

function shiftFormStart(values: EventFormValues, date: string, startTime: string): EventFormValues {
  if (!isCalendarDate(date)) {
    return { ...values, date };
  }

  if (values.allDay && isCalendarDate(values.date) && isCalendarDate(values.endDate)) {
    const span = calendarDaysBetween(values.date, values.endDate);

    return {
      ...values,
      date,
      endDate: addCalendarDays(date, Math.max(0, span)),
    };
  }

  try {
    const oldStart = Date.parse(localDateTimeToIso(values.date, values.startTime));
    const oldEnd = Date.parse(localDateTimeToIso(values.endDate, values.endTime));
    const newStart = Date.parse(localDateTimeToIso(date, startTime));
    const duration = oldEnd - oldStart;

    if (duration > 0) {
      const newEnd = new Date(newStart + duration);

      return {
        ...values,
        date,
        startTime,
        endDate: getDateKey(newEnd),
        endTime: formatTimeInput(newEnd),
      };
    }
  } catch {
    return { ...values, date, startTime, endDate: values.endDate < date ? date : values.endDate };
  }

  return { ...values, date, startTime, endDate: values.endDate < date ? date : values.endDate };
}

export function formToEvent(form: EventFormValues): CreateEventInput {
  const content = {
    calendarId: form.calendarId,
    title: form.title,
    location: form.location,
    description: form.description,
  };

  if (!isCalendarDate(form.date) || !isCalendarDate(form.endDate)) {
    throw new Error("Enter a valid date.");
  }

  if (form.endDate < form.date) {
    throw new Error("End date cannot be before start date.");
  }

  if (form.allDay) {
    return validateEvent({
      ...content,
      allDay: true,
      startsAt: form.date,
      endsAt: addCalendarDays(form.endDate, 1),
    });
  }

  return validateEvent({
    ...content,
    startsAt: localDateTimeToIso(form.date, form.startTime),
    endsAt: localDateTimeToIso(form.endDate, form.endTime),
  });
}

export function formToSubmission(
  form: EventFormValues,
  timeZone: string,
  seriesAllowed: boolean,
): { input: CreateEventInput; series: CreateSeriesInput | null } {
  const input = formToEvent(form);
  const recurrence = repeatToConfig(form.repeat, form.date);

  if (!recurrence) return { input, series: null };

  if (!seriesAllowed) {
    throw new Error("Repeating events are only available in local calendars.");
  }

  return {
    input,
    series: { event: { ...input, calendarId: form.calendarId }, timeZone, recurrence },
  };
}
