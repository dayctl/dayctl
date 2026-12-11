import type { RecurrenceConfig, RecurrenceWeekday } from "../event.types";
import { calendarDateToLocalDate } from "../../../shared/calendarDate";
import { WEEKDAYS } from "./recurrenceForm";

const ORDINALS: Record<number, string> = { 1: "first", 2: "second", 3: "third", 4: "fourth" };
const UNITS = { daily: "day", weekly: "week", monthly: "month", yearly: "year" } as const;

export function weekdayName(weekday: RecurrenceWeekday): string {
  const monday = new Date(2024, 0, 1);
  monday.setDate(1 + WEEKDAYS.indexOf(weekday));

  return new Intl.DateTimeFormat(undefined, { weekday: "long" }).format(monday);
}

function formatList(items: readonly string[]): string {
  return new Intl.ListFormat(undefined, { style: "long", type: "conjunction" }).format(items);
}

function formatEndDate(date: string, anchorDate: string): string {
  const day = calendarDateToLocalDate(date);
  const sameYear = day.getFullYear() === calendarDateToLocalDate(anchorDate).getFullYear();

  return new Intl.DateTimeFormat(undefined, {
    month: "long",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(day);
}

function everyUnit(config: RecurrenceConfig): string {
  const unit = UNITS[config.frequency];

  return config.interval === 1 ? `every ${unit}` : `every ${config.interval} ${unit}s`;
}

function pattern(config: RecurrenceConfig, anchorDate: string): string | null {
  const anchor = calendarDateToLocalDate(anchorDate);

  switch (config.frequency) {
    case "daily":
      return everyUnit(config);
    case "weekly": {
      const days = config.weekdays?.map(weekdayName) ?? [];

      if (days.length === 0) return null;

      return config.interval === 1
        ? `every ${formatList(days)}`
        : `${everyUnit(config)} on ${formatList(days)}`;
    }
    case "monthly": {
      if (config.monthly?.kind === "dayOfMonth") {
        return config.interval === 1
          ? `on day ${anchor.getDate()} of each month`
          : `${everyUnit(config)} on day ${anchor.getDate()}`;
      }

      if (config.monthly?.kind !== "weekdayPosition") return null;

      const position = config.monthly.position === -1 ? "last" : ORDINALS[config.monthly.position];
      const weekday = weekdayName(WEEKDAYS[(anchor.getDay() + 6) % 7]);

      if (!position) return null;

      return config.interval === 1
        ? `on the ${position} ${weekday} of each month`
        : `${everyUnit(config)} on the ${position} ${weekday}`;
    }
    case "yearly": {
      const day = new Intl.DateTimeFormat(undefined, { month: "long", day: "numeric" }).format(
        anchor,
      );

      return config.interval === 1 ? `every year on ${day}` : `${everyUnit(config)} on ${day}`;
    }
  }
}

export function describeRecurrence(config: RecurrenceConfig, anchorDate: string): string | null {
  const base = pattern(config, anchorDate);

  if (base === null) return null;

  switch (config.end.kind) {
    case "never":
      return `Repeats ${base}`;
    case "onDate":
      return `Repeats ${base}, until ${formatEndDate(config.end.date, anchorDate)}`;
    case "afterCount":
      return `Repeats ${base}, ${config.end.count} ${config.end.count === 1 ? "time" : "times"}`;
  }
}
