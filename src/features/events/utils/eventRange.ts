import type { CalendarEvent, EventDateWindow } from "../event.types";

import { addDays, calendarDateToLocalDate } from "../../../shared/calendarDate";

import { getDateKey } from "../../../shared/calendarDate";

export function getEventStart(event: CalendarEvent): Date {
  return event.allDay ? calendarDateToLocalDate(event.startsAt) : new Date(event.startsAt);
}

export function getEventEnd(event: CalendarEvent): Date {
  return event.allDay ? calendarDateToLocalDate(event.endsAt) : new Date(event.endsAt);
}

export function isEventPast(event: CalendarEvent, now: Date): boolean {
  return getEventEnd(event) <= now;
}

export function eventOccursOnDate(event: CalendarEvent, date: Date): boolean {
  if (event.allDay) {
    const key = getDateKey(date);

    return event.startsAt <= key && key < event.endsAt;
  }

  const dayStart = new Date(date);
  dayStart.setHours(0, 0, 0, 0);

  const dayEnd = new Date(dayStart);
  dayEnd.setDate(dayEnd.getDate() + 1);

  const eventStart = Date.parse(event.startsAt);
  const eventEnd = Date.parse(event.endsAt);

  return (
    Number.isFinite(eventStart) &&
    Number.isFinite(eventEnd) &&
    eventEnd > eventStart &&
    eventStart < dayEnd.getTime() &&
    eventEnd > dayStart.getTime()
  );
}

export function compareEvents(first: CalendarEvent, second: CalendarEvent): number {
  if (Boolean(first.allDay) !== Boolean(second.allDay)) {
    return first.allDay ? -1 : 1;
  }

  return (
    getEventStart(first).getTime() - getEventStart(second).getTime() ||
    first.id.localeCompare(second.id)
  );
}

export function getEventsForDay(events: readonly CalendarEvent[], date: Date): CalendarEvent[] {
  return events.filter((event) => eventOccursOnDate(event, date)).sort(compareEvents);
}

export interface EventDateIndex {
  byDate: ReadonlyMap<string, readonly CalendarEvent[]>;
  events: readonly CalendarEvent[];
}

function lowerBound(dates: readonly string[], target: string): number {
  let low = 0;
  let high = dates.length;

  while (low < high) {
    const middle = (low + high) >>> 1;
    if (dates[middle] < target) low = middle + 1;
    else high = middle;
  }

  return low;
}

export function indexEventsByDate(
  events: readonly CalendarEvent[],
  dates: readonly Date[],
): EventDateIndex {
  const keys = [...new Set(dates.map(getDateKey))].sort();
  const byDate = new Map(keys.map((key) => [key, [] as CalendarEvent[]]));
  const included = new Set<string>();

  for (const event of events) {
    let first: string;
    let afterLast: string;

    if (event.allDay) {
      first = event.startsAt;
      afterLast = event.endsAt;
    } else {
      const start = new Date(event.startsAt);
      const end = new Date(event.endsAt);
      if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end < start)
        continue;

      const startDay = new Date(start);
      startDay.setHours(0, 0, 0, 0);
      first = getDateKey(startDay);

      const endDay = new Date(end);
      endDay.setHours(0, 0, 0, 0);
      afterLast = getDateKey(
        end.getTime() === start.getTime() || end.getTime() !== endDay.getTime()
          ? addDays(endDay, 1)
          : endDay,
      );
    }

    const from = lowerBound(keys, first);
    const to = lowerBound(keys, afterLast);

    for (let index = from; index < to; index += 1) {
      byDate.get(keys[index])?.push(event);
      included.add(event.id);
    }
  }

  return {
    byDate,
    events: events.filter((event) => included.has(event.id)),
  };
}

export function eventOverlapsDates(event: CalendarEvent, window: EventDateWindow): boolean {
  if (event.allDay) {
    return event.startsAt < window.endDate && event.endsAt > window.startDate;
  }

  return (
    Date.parse(event.startsAt) < calendarDateToLocalDate(window.endDate).getTime() &&
    Date.parse(event.endsAt) > calendarDateToLocalDate(window.startDate).getTime()
  );
}
