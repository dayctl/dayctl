import type { Calendar } from "../../calendars/calendar.types";
import type { CalendarEvent } from "../event.types";

export function getWritableCalendarIds(calendars: readonly Calendar[]): Set<string> {
  return new Set(
    calendars
      .filter((calendar) => calendar.accessLevel === "owner" || calendar.accessLevel === "writer")
      .map((calendar) => calendar.id),
  );
}

export function withEventPermissions<T extends readonly CalendarEvent[]>(
  events: T,
  calendars: readonly Calendar[],
): T | CalendarEvent[] {
  const writable = getWritableCalendarIds(calendars);
  const locked = new Set(
    calendars.filter((calendar) => !writable.has(calendar.id)).map((calendar) => calendar.id),
  );

  if (!locked.size) return events;

  return events.map((event) =>
    event.calendarId && locked.has(event.calendarId) ? { ...event, readOnly: true } : event,
  );
}
