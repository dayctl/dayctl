import { addDays, calendarDateToLocalDate, getDateKey } from "../../../shared/calendarDate";
import { formatClockTime } from "../../../shared/formatters";
import type { TimeFormat } from "../../../shared/formatters";
import { calendarDaysBetween } from "../../events/utils/eventDate";
import type { TaskTimeBlock } from "../task.types";

export const DUE_DATE_TIME_MESSAGE = "A due date has no time. Schedule the task to give it one.";

const weekday = new Intl.DateTimeFormat("en", { weekday: "long" });
const dayMonth = new Intl.DateTimeFormat("en", { day: "numeric", month: "short" });
const YEAR_AFTER_DAYS = 300;
const dayMonthYear = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function relativeDay(day: string, today: string): string | null {
  if (day === today) return "Today";

  const start = calendarDateToLocalDate(today);
  if (day === getDateKey(addDays(start, 1))) return "Tomorrow";
  return day === getDateKey(addDays(start, -1)) ? "Yesterday" : null;
}

function formatDate(day: string, today: string): string {
  const near = Math.abs(calendarDaysBetween(today, day)) < YEAR_AFTER_DAYS;

  return (near ? dayMonth : dayMonthYear).format(calendarDateToLocalDate(day));
}

export function formatShortDay(day: string, today: string): string {
  return relativeDay(day, today) ?? formatDate(day, today);
}

export function formatDayPhrase(label: string, day: string, today: string): string {
  const relative = relativeDay(day, today)?.toLowerCase();

  return `${label} ${relative ?? formatDate(day, today)}`;
}

export function formatDayHeading(day: string, today: string): string {
  const name = relativeDay(day, today) ?? weekday.format(calendarDateToLocalDate(day));

  return `${name}, ${formatDate(day, today)}`;
}

export function formatLongDay(day: string): string {
  const date = calendarDateToLocalDate(day);

  return `${weekday.format(date)}, ${dayMonth.format(date)}`;
}

export function formatBlockTimes(
  { startsAt, endsAt }: Pick<TaskTimeBlock, "startsAt" | "endsAt">,
  format: TimeFormat,
): string {
  return `${formatClockTime(new Date(startsAt), format)} – ${formatClockTime(new Date(endsAt), format)}`;
}
