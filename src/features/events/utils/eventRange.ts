import type { CalendarEvent, EventDateWindow } from "../event.types";

import { calendarDateToLocalDate } from "../../../shared/calendarDate";

import { getDateKey } from "../../../shared/calendarDate";

export function getEventStart(event: CalendarEvent): Date {
  return event.allDay ? calendarDateToLocalDate(event.startsAt) : new Date(event.startsAt);
}

export function getEventEnd(event: CalendarEvent): Date {
  return event.allDay ? calendarDateToLocalDate(event.endsAt) : new Date(event.endsAt);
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

export function eventOverlapsDates(event: CalendarEvent, window: EventDateWindow): boolean {
  if (event.allDay) {
    return event.startsAt < window.endDate && event.endsAt > window.startDate;
  }

  return (
    Date.parse(event.startsAt) < calendarDateToLocalDate(window.endDate).getTime() &&
    Date.parse(event.endsAt) > calendarDateToLocalDate(window.startDate).getTime()
  );
}
