import { getDateKey } from "./calendarDate";
import { formatCalendarDate } from "./dateFormat";
import type { DateFormat } from "./dateFormat";

export type TimeFormat = "24h" | "12h";

const weekdayFormatters = new Map<string, Intl.DateTimeFormat>();

function getWeekdayFormatter(locale: string) {
  let formatter = weekdayFormatters.get(locale);

  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, { weekday: "long" });
    weekdayFormatters.set(locale, formatter);
  }

  return formatter;
}

export function formatFullCalendarDate(date: Date, format: DateFormat, locale = "en"): string {
  const weekday = getWeekdayFormatter(locale).format(date);
  return `${weekday}, ${formatCalendarDate(getDateKey(date), format)}`;
}

export function formatEventTitle(title: string): string {
  return title || "(No title)";
}

export function formatMinute(minute: number): string {
  const hours = String(Math.floor(minute / 60)).padStart(2, "0");

  return `${hours}:${String(minute % 60).padStart(2, "0")}`;
}

export function formatClockMinute(minute: number, format: TimeFormat): string {
  if (format === "24h") {
    return formatMinute(minute);
  }

  const hours = Math.floor(minute / 60) % 24;

  return `${hours % 12 || 12}:${String(minute % 60).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}

export function formatClockTime(date: Date, format: TimeFormat): string {
  return formatClockMinute(date.getHours() * 60 + date.getMinutes(), format);
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;

  return [hours > 0 ? `${hours}h` : "", remainder > 0 ? `${remainder}m` : ""]
    .filter(Boolean)
    .join(" ");
}
