import { calendarDateToLocalDate } from "../../../shared/calendarDate";
import { formatMinute } from "../../../shared/formatters";
import type { CalendarEvent } from "../event.types";
import type { EventDraft } from "../eventOverlay.types";
import { addCalendarDays, calendarDaysBetween, localDateTimeToIso } from "./eventDate";
import { draftToForm, formatTimeInput, formToEvent } from "./eventForm";

export interface EventClipboardItem {
  title: string;
  description?: string;
  location?: string;
  allDay: boolean;
  durationMs: number;
  spanDays: number;
}

export function copyEvent(event: CalendarEvent): EventClipboardItem {
  const { title, description, location } = event;

  return event.allDay
    ? {
        title,
        description,
        location,
        allDay: true,
        durationMs: 0,
        spanDays: calendarDaysBetween(event.startsAt, event.endsAt),
      }
    : {
        title,
        description,
        location,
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
  const content = { title: item.title, description: item.description, location: item.location };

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
