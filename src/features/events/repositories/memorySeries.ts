import { calendarDateToLocalDate, getDateKey } from "../../../shared/calendarDate";
import type {
  CalendarEvent,
  CreateEventInput,
  CreateSeriesInput,
  EventDateWindow,
  RecurrenceConfig,
} from "../event.types";
import { WEEKDAYS, weekdayOf, weekdayPosition } from "../utils/recurrenceForm";
import { addCalendarDays, calendarDaysBetween } from "../utils/eventDate";
import { eventOverlapsDates } from "../utils/eventRange";

export type MemoryEventInput = CreateEventInput & Pick<CalendarEvent, "reminders">;

export interface MemorySeries {
  id: string;
  input: CreateSeriesInput;
  revision: number;
  exceptions: Map<string, MemoryEventInput | null>;
}

const MAX_DAYS = 732;

function monthsBetween(from: string, to: string): number {
  return (
    (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
    Number(to.slice(5, 7)) -
    Number(from.slice(5, 7))
  );
}

function matches(config: RecurrenceConfig, start: string, day: string): boolean {
  const days = calendarDaysBetween(start, day);
  const startsOnWeekday = WEEKDAYS.indexOf(weekdayOf(start));

  switch (config.frequency) {
    case "daily":
      return days % config.interval === 0;
    case "weekly":
      return (
        Math.floor((days + startsOnWeekday) / 7) % config.interval === 0 &&
        (config.weekdays ?? []).includes(weekdayOf(day))
      );
    case "monthly": {
      if (monthsBetween(start, day) % config.interval !== 0) return false;
      if (config.monthly?.kind !== "weekdayPosition") return day.slice(8) === start.slice(8);

      const { nth, last } = weekdayPosition(day);

      return (
        weekdayOf(day) === weekdayOf(start) &&
        (config.monthly.position === -1 ? last : nth === config.monthly.position)
      );
    }
    case "yearly":
      return (
        monthsBetween(start, day) % (12 * config.interval) === 0 && day.slice(5) === start.slice(5)
      );
  }
}

function occurrenceOf(series: MemorySeries, day: string): CalendarEvent {
  const { event } = series.input;
  const shared = {
    ...event,
    id: `${series.id}/${originalStartOf(series, day)}`,
    calendarId: event.calendarId,
    reminders: series.input.reminders?.minutes,
  };

  if (event.allDay) {
    const length = calendarDaysBetween(event.startsAt, event.endsAt);

    return { ...shared, startsAt: day, endsAt: addCalendarDays(day, length) };
  }

  const start = new Date(event.startsAt);
  const shifted = new Date(calendarDateToLocalDate(day));
  shifted.setHours(start.getHours(), start.getMinutes());

  return {
    ...shared,
    startsAt: shifted.toISOString(),
    endsAt: new Date(shifted.getTime() + Date.parse(event.endsAt) - start.getTime()).toISOString(),
  };
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function originalStartOf(series: MemorySeries, day: string): string {
  const { event } = series.input;
  const key = day.replace(/-/g, "");

  if (event.allDay) return key;

  const start = new Date(event.startsAt);

  return `${key}T${pad(start.getHours())}${pad(start.getMinutes())}${pad(start.getSeconds())}`;
}

export function firstDay(series: MemorySeries): string {
  const { event } = series.input;

  return event.allDay ? event.startsAt : getDateKey(new Date(event.startsAt));
}

export function previewOccurrences(series: MemorySeries, window: EventDateWindow): CalendarEvent[] {
  const { recurrence } = series.input;
  const start = firstDay(series);
  const end = recurrence.end;
  const limit = end.kind === "onDate" ? end.date : addCalendarDays(start, MAX_DAYS);
  const found: CalendarEvent[] = [];
  let generated = 0;

  for (let day = start; day <= limit; day = addCalendarDays(day, 1)) {
    if (!matches(recurrence, start, day)) continue;
    if (end.kind === "afterCount" && generated >= end.count) break;

    generated += 1;
    const originalStart = originalStartOf(series, day);
    const changed = series.exceptions.get(originalStart);

    if (changed === null) continue;

    found.push({
      ...(changed
        ? { ...changed, id: `${series.id}/${originalStart}` }
        : occurrenceOf(series, day)),
      calendarId: series.input.event.calendarId,
      occurrence: {
        seriesId: series.id,
        originalStart,
        revision: String(series.revision),
        modified: changed !== undefined,
        recurrence,
      },
    });
  }

  return found.filter((item) => eventOverlapsDates(item, window));
}
