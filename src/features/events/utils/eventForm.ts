import type { CalendarEvent } from "../event.types";

import type { EventDraft } from "../eventOverlay.types";

import { calendarDateToLocalDate, getDateKey, isCalendarDate } from "../../../shared/calendarDate";
import { addCalendarDays, calendarDaysBetween, localDateTimeToIso } from "./eventDate";

import { formatMinute } from "../../../shared/formatters";
import { DEFAULT_REPEAT, normalizeRepeat } from "./recurrenceForm";
import { configToRepeat } from "./recurrenceFormConfig";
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
  reminders: readonly number[];
  remindersSynced: boolean;
}

export const DEFAULT_START_MINUTE = 540;

export function createEventDraft(
  date: Date,
  startMinute = DEFAULT_START_MINUTE,
  durationMinutes = 60,
): EventDraft {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);

  const normalizedStart = Number.isFinite(startMinute)
    ? Math.max(0, Math.min(1439, Math.floor(startMinute)))
    : DEFAULT_START_MINUTE;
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
    calendarId: draft.calendarId ?? "local-personal",
    allDay: draft.allDay ?? false,
    date,
    startTime: draft.startTime,
    endDate: getDateKey(draft.endDate),
    endTime: draft.endTime,
    location: draft.location ?? "",
    description: draft.description ?? "",
    repeat: DEFAULT_REPEAT,
    reminders: draft.reminders ?? [],
    remindersSynced: false,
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
    reminders: event.reminders ?? [],
    remindersSynced: event.remindersSynced ?? false,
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
