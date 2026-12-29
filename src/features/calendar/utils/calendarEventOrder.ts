import { calendarDateToLocalDate, getDateKey } from "../../../shared/calendarDate";
import type { CalendarEvent } from "../../events/event.types";
import { getCursorMinute } from "./calendarCursor";
import type { CalendarCursor } from "./calendarCursor";

function toMs(event: CalendarEvent, value: string): number {
  return event.allDay ? calendarDateToLocalDate(value).getTime() : Date.parse(value);
}

interface OrderedEvent {
  event: CalendarEvent;
  start: number;
  end: number;
}

function compareEvents(first: OrderedEvent, second: OrderedEvent): number {
  return (
    first.start - second.start ||
    Number(Boolean(second.event.allDay)) - Number(Boolean(first.event.allDay)) ||
    first.end - second.end ||
    (first.event.id < second.event.id ? -1 : first.event.id > second.event.id ? 1 : 0)
  );
}

export function sortEvents(events: readonly CalendarEvent[]): CalendarEvent[] {
  return events
    .map((event) => ({
      event,
      start: toMs(event, event.startsAt),
      end: toMs(event, event.endsAt),
    }))
    .sort(compareEvents)
    .map(({ event }) => event);
}

export function getEventCursor(event: CalendarEvent): CalendarCursor {
  if (event.allDay) {
    return { date: calendarDateToLocalDate(event.startsAt), minute: 540 };
  }

  const start = new Date(event.startsAt);

  return { date: calendarDateToLocalDate(getDateKey(start)), minute: getCursorMinute(start) };
}

export function getAdjacentEvent(
  order: readonly CalendarEvent[],
  currentId: string | null,
  direction: 1 | -1,
): CalendarEvent | null {
  if (order.length === 0) {
    return null;
  }

  const index = order.findIndex((event) => event.id === currentId);

  if (index === -1) {
    return direction === 1 ? order[0] : order[order.length - 1];
  }

  return order[(index + direction + order.length) % order.length];
}
