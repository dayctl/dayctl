import { addMonths, getDateKey, isCalendarDate, startOfMonth } from "./calendarDate";
import type { WeekStart } from "./calendarDate";
import type { DateFormat } from "./dateFormat";
import { normalizeDateWord } from "./dateNames";
import { getIsoWeek } from "./isoWeek";
import { formatClockMinute, formatFullCalendarDate } from "./formatters";
import type { TimeFormat } from "./formatters";
import { OUT_OF_RANGE, parseDay, UNKNOWN } from "./dateExpressionDay";

export interface DateExpressionContext {
  today: Date;
  selected?: Date;
  format: DateFormat;
  weekStart?: WeekStart;
  locale?: string;
}

export interface DateDestination {
  date: Date;
  minute?: number;
}

export type DateExpressionResult =
  ({ ok: true } & DateDestination) | { ok: false; message: string };

const TIME = /^(\d{1,2})(?::([0-5]\d))?\s?(am|pm)?$/;
export function parseClockTime(text: string): number | null {
  const match = TIME.exec(text);

  if (!match || (match[2] === undefined && match[3] === undefined)) return null;

  const hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);

  if (match[3]) {
    if (hour < 1 || hour > 12) return null;

    return ((hour % 12) + (match[3] === "pm" ? 12 : 0)) * 60 + minute;
  }

  return hour < 24 ? hour * 60 + minute : null;
}

function isSupported(date: Date): boolean {
  return isCalendarDate(getDateKey(date)) && date.getFullYear() > 0;
}

export function parseDateExpression(
  input: string,
  context: DateExpressionContext,
): DateExpressionResult {
  const text = normalizeDateWord(input);

  if (!text) return { ok: false, message: UNKNOWN };
  if (text === "now") {
    const now = new Date();

    return { ok: true, date: context.today, minute: now.getHours() * 60 + now.getMinutes() };
  }

  const time = /(?:^|\s)(\d{1,2}:\d{2}(?:\s?[ap]m)?|\d{1,2}\s?[ap]m)$/.exec(text);
  const minute = time ? parseClockTime(time[1]) : undefined;

  if (time && minute === null) return { ok: false, message: `${time[1]} is not a real time.` };

  const day = time ? text.slice(0, time.index).trim() : text;
  const date = day ? parseDay(day, context) : (context.selected ?? context.today);

  if (date === null) return { ok: false, message: `“${input.trim()}” is not a date. ${UNKNOWN}` };
  if (typeof date === "string") return { ok: false, message: date };
  if (!isSupported(date)) return { ok: false, message: OUT_OF_RANGE };

  return { ok: true, date, ...(typeof minute === "number" && { minute }) };
}

export function describeDestination(
  { date, minute }: DateDestination,
  format: DateFormat,
  timeFormat: TimeFormat,
): string {
  const day = formatFullCalendarDate(date, format);

  return minute === undefined ? day : `${day} at ${formatClockMinute(minute, timeFormat)}`;
}

export function getDateSuggestions(today: Date): readonly string[] {
  const month = (amount: number) =>
    new Intl.DateTimeFormat("en", { month: "long" })
      .format(addMonths(startOfMonth(today), amount))
      .toLowerCase();

  return [
    "today",
    "tomorrow",
    "yesterday",
    "next week",
    "last week",
    "next month",
    "last month",
    "next monday",
    "last friday",
    `week ${getIsoWeek(today).week}`,
    month(1),
    "+3d",
    "-2w",
    "+1y",
  ];
}
