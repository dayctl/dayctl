import { calendarDateToLocalDate, getDateKey } from "../../../shared/calendarDate";
import type {
  CalendarEvent,
  CreateSeriesInput,
  EventDateWindow,
  RecurrenceConfig,
} from "../event.types";
import { WEEKDAYS, weekdayOf, weekdayPosition } from "../utils/recurrenceForm";
import { addCalendarDays, calendarDaysBetween } from "../utils/eventDate";
import { eventOverlapsDates } from "../utils/eventRange";

export interface MemorySeries {
  id: string;
  input: CreateSeriesInput;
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
  const key = day.replace(/-/g, "");
  const shared = { ...event, id: `${series.id}/${key}`, calendarId: event.calendarId };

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

export function previewOccurrences(series: MemorySeries, window: EventDateWindow): CalendarEvent[] {
  const { event, recurrence } = series.input;
  const start = event.allDay ? event.startsAt : getDateKey(new Date(event.startsAt));
  const end = recurrence.end;
  const limit = end.kind === "onDate" ? end.date : addCalendarDays(start, MAX_DAYS);
  const found: CalendarEvent[] = [];

  for (let day = start; day <= limit; day = addCalendarDays(day, 1)) {
    if (!matches(recurrence, start, day)) continue;
    if (end.kind === "afterCount" && found.length >= end.count) break;

    found.push({
      ...occurrenceOf(series, day),
      occurrence: {
        seriesId: series.id,
        originalStart: `${day.replace(/-/g, "")}T000000`,
        modified: false,
        recurrence,
      },
    });
  }

  return found.filter((item) => eventOverlapsDates(item, window));
}
