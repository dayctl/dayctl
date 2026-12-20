import { calendarDateToLocalDate, getDateKey } from "../../../../shared/calendarDate";
import type { CalendarEvent } from "../../../events/event.types";
import {
  compareEvents,
  eventOccursOnDate,
  getEventEnd,
  getEventStart,
} from "../../../events/utils/eventRange";

export function groupTimelineEvents(events: readonly CalendarEvent[], selectedDate: Date) {
  const selectedKey = getDateKey(selectedDate);
  const groups = new Map<string, CalendarEvent[]>();

  for (const event of events) {
    const eventDate = event.allDay ? event.startsAt : getDateKey(getEventStart(event));

    if (eventDate < selectedKey && !eventOccursOnDate(event, selectedDate)) {
      continue;
    }

    const key = eventDate < selectedKey ? selectedKey : eventDate;

    const group = groups.get(key) ?? [];

    group.push(event);
    groups.set(key, group);
  }

  return Array.from(groups.entries())
    .sort(([first], [second]) => first.localeCompare(second))
    .map(([key, events]) => ({
      key,
      date: calendarDateToLocalDate(key),
      events: events.sort(compareEvents),
    }));
}

export type TimelineEventState = "past" | "current" | "upcoming";

export function getTimelineState(event: CalendarEvent, now: Date): TimelineEventState {
  if (getEventEnd(event) <= now) return "past";

  return getEventStart(event) <= now ? "current" : "upcoming";
}
