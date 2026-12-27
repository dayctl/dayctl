import {
  addDays,
  addMonths,
  calendarDateToLocalDate,
  getDateKey,
  isCalendarDate,
  startOfMonth,
  startOfWeek,
} from "./calendarDate";
import type { WeekStart } from "./calendarDate";
import type { DateFormat } from "./dateFormat";
import { getDateNames, normalizeDateWord } from "./dateNames";
import { getIsoWeek } from "./isoWeek";
import { formatClockMinute, formatFullCalendarDate } from "./formatters";
import type { TimeFormat } from "./formatters";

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

type DayResult = Date | string | null;

const UNKNOWN = "Try a date, tomorrow, next monday, +3d, week 12 or 14:30.";
const OUT_OF_RANGE = "That date is outside the supported range.";
const TIME = /^(\d{1,2})(?::([0-5]\d))?\s?(am|pm)?$/;
const NUMERIC = /^(\d+)([./-])(\d+)(?:\2(\d*))?$/;
const OFFSET = /^([+-])(\d{1,5})([dwmy])$/;
const DIRECTIONS = new Map([
  ["next", 1],
  ["last", -1],
  ["previous", -1],
  ["prev", -1],
]);
const UNITS = new Map([
  ["day", "d"],
  ["week", "w"],
  ["month", "m"],
  ["year", "y"],
]);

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

function shift(date: Date, amount: number, unit: string): Date {
  switch (unit) {
    case "d":
      return addDays(date, amount);
    case "w":
      return addDays(date, amount * 7);
    case "m":
      return addMonths(date, amount);
    default:
      return addMonths(date, amount * 12);
  }
}

function toDate(year: number, month: number, day: number): Date | null {
  const key = [
    String(year).padStart(4, "0"),
    String(month).padStart(2, "0"),
    String(day).padStart(2, "0"),
  ].join("-");

  return year > 0 && isCalendarDate(key) ? calendarDateToLocalDate(key) : null;
}

function parseNumericDate(text: string, { today, format }: DateExpressionContext): DayResult {
  const match = NUMERIC.exec(text);

  if (!match) return null;

  const [, first, separator, second, last = ""] = match;

  if (first.length === 4 && last) {
    return (
      toDate(Number(first), Number(second), Number(last)) ??
      `${text} is not a real date. Use YYYY-MM-DD.`
    );
  }

  if (first.length > 2 || second.length > 2 || (last && last.length !== 4)) {
    return `Write ${text} with a four-digit year, such as ${format}.`;
  }

  const monthFirst = format.startsWith("MM") || (format.startsWith("YYYY") && separator !== ".");
  const [day, month] = monthFirst ? [second, first] : [first, second];

  return (
    toDate(last ? Number(last) : today.getFullYear(), Number(month), Number(day)) ??
    `${text} is not a real date when read as ${monthFirst ? "month and day" : "day and month"}.`
  );
}

function parseIsoWeek(text: string, today: Date): DayResult {
  const match = /^(?:week |w)(\d{1,2})(?:[ /](\d{4}))?$/.exec(text);

  if (!match) return null;

  const week = Number(match[1]);
  const year = match[2] ? Number(match[2]) : getIsoWeek(today).weekYear;
  const fourth = toDate(year, 1, 4);

  if (!fourth) return OUT_OF_RANGE;

  const monday = addDays(startOfWeek(fourth), (week - 1) * 7);
  const resolved = getIsoWeek(monday);

  return resolved.week === week && resolved.weekYear === year
    ? monday
    : `${year} has no week ${week}.`;
}

function parseWeekday(text: string, context: DateExpressionContext): DayResult {
  const [first, second] = text.split(" ");
  const { weekdays } = getDateNames(context.locale);
  const weekday = weekdays.get(second ?? first);

  if (weekday === undefined) return null;

  const { today } = context;
  const ahead = (weekday - today.getDay() + 7) % 7;

  if (second === undefined) return addDays(today, ahead);
  if (first === "this") {
    const start = startOfWeek(today, context.weekStart);

    return addDays(start, (weekday - start.getDay() + 7) % 7);
  }
  const direction = DIRECTIONS.get(first);

  return direction ? addDays(today, direction > 0 ? ahead || 7 : ahead - 7) : null;
}

function parseMonth(text: string, { today, locale }: DateExpressionContext): DayResult {
  const { months } = getDateNames(locale);
  const words = text.split(" ").map((word) => word.replace(/[.,]$/, ""));
  const index = words.findIndex((word) => months.has(word));

  if (index < 0 || words.length > 3) return null;

  const month = months.get(words[index])!;
  const numbers = words.filter((_, position) => position !== index);
  const year = numbers.find((word) => /^\d{4}$/.test(word));
  const day = numbers.find((word) => /^\d{1,2}$/.test(word));

  if (numbers.length !== Number(Boolean(year)) + Number(Boolean(day))) return null;

  return (
    toDate(year ? Number(year) : today.getFullYear(), month, day ? Number(day) : 1) ??
    `${text} is not a real date.`
  );
}

function parseDay(text: string, context: DateExpressionContext): DayResult {
  const { today } = context;

  if (text === "today") return today;
  if (text === "tomorrow" || text === "tom") return addDays(today, 1);
  if (text === "yesterday") return addDays(today, -1);

  const offset = OFFSET.exec(text);

  if (offset) return shift(today, Number(`${offset[1]}${offset[2]}`), offset[3]);

  const [first, second, ...rest] = text.split(" ");
  const direction = DIRECTIONS.get(first);
  const unit = UNITS.get(second);

  if (direction && unit && rest.length === 0) return shift(today, direction, unit);

  if (/^\d{4}$/.test(text)) return toDate(Number(text), 1, 1) ?? OUT_OF_RANGE;

  return (
    parseNumericDate(text, context) ??
    parseIsoWeek(text, today) ??
    parseWeekday(text, context) ??
    parseMonth(text, context)
  );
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
