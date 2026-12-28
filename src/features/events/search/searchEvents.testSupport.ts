import type { CalendarEvent } from "../event.types";

export function event(
  id: string,
  title: string,
  overrides: Partial<CalendarEvent> = {},
): CalendarEvent {
  return {
    id,
    title,
    calendarId: "local-personal",
    startsAt: "2026-12-09T09:00:00.000Z",
    endsAt: "2026-12-09T10:00:00.000Z",
    ...overrides,
  };
}
