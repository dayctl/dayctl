import { calendarDateToLocalDate } from "../../../shared/calendarDate";
import { formatMinute } from "../../../shared/formatters";
import type { CalendarEvent } from "../event.types";
import type { EventDraft } from "../eventOverlay.types";
import { addCalendarDays, calendarDaysBetween, localDateTimeToIso } from "./eventDate";
import { draftToForm, formatTimeInput } from "./eventForm";
import { formToEvent } from "./eventFormSubmission";

export interface EventClipboardItem {
  calendarId?: string;
  title: string;
  description?: string;
  location?: string;
  allDay: boolean;
  durationMs: number;
  spanDays: number;
  reminders?: readonly number[];
}

export function copyEvent(event: CalendarEvent): EventClipboardItem {
  const { calendarId, title, description, location, reminders = [] } = event;
  const content = {
    calendarId: calendarId ?? "local-personal",
    title,
    description,
    location,
    reminders,
  };

  return event.allDay
    ? {
        ...content,
        allDay: true,
        durationMs: 0,
        spanDays: calendarDaysBetween(event.startsAt, event.endsAt),
      }
    : {
        ...content,
        allDay: false,
        durationMs: Date.parse(event.endsAt) - Date.parse(event.startsAt),
        spanDays: 0,
      };
}

export function pasteEventDraft(
  item: EventClipboardItem,
  date: string,
  minute: number,
): EventDraft | null {
  const content = {
    calendarId: item.calendarId,
    title: item.title,
    description: item.description,
    location: item.location,
    reminders: item.reminders,
  };

  try {
    let draft: EventDraft;

    if (item.allDay) {
      draft = {
        ...content,
        allDay: true,
        date: calendarDateToLocalDate(date),
        endDate: calendarDateToLocalDate(addCalendarDays(date, item.spanDays - 1)),
        startTime: "09:00",
        endTime: "10:00",
      };
    } else {
      const end = new Date(
        Date.parse(localDateTimeToIso(date, formatMinute(minute))) + item.durationMs,
      );

      draft = {
        ...content,
        date: calendarDateToLocalDate(date),
        endDate: new Date(end.getFullYear(), end.getMonth(), end.getDate()),
        startTime: formatMinute(minute),
        endTime: formatTimeInput(end),
      };
    }

    formToEvent(draftToForm(draft), { untitledAllowed: item.title === "" });

    return draft;
  } catch {
    return null;
  }
}
