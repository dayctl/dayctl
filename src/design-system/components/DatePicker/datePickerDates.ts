import {
  calendarDateToLocalDate,
  endOfMonth,
  getDateKey,
  getToday,
  isCalendarDate,
  startOfMonth,
} from "../../../shared/calendarDate";
import { parseDateExpression } from "../../../shared/dateExpression";
import { padDateFields, parseFormattedDate } from "../../../shared/dateFormat";
import type { DateFormat } from "../../../shared/dateFormat";

export interface DateRange {
  min?: string;
  max?: string;
}

const YEAR_SPAN = 60;

export function parseDate(value: string | undefined): Date | null {
  return value && isCalendarDate(value) ? calendarDateToLocalDate(value) : null;
}

export function isWithinRange(date: Date, { min, max }: DateRange): boolean {
  const key = getDateKey(date);

  return (!min || key >= min) && (!max || key <= max);
}

export function clampDate(date: Date, range: DateRange): Date {
  const key = getDateKey(date);
  const min = parseDate(range.min);
  const max = parseDate(range.max);

  if (min && range.min && key < range.min) {
    return min;
  }

  return max && range.max && key > range.max ? max : date;
}

export function isMonthDisabled(month: Date, { min, max }: DateRange): boolean {
  const first = getDateKey(startOfMonth(month));
  const last = getDateKey(endOfMonth(month));

  return Boolean((max && first > max) || (min && last < min));
}

export function withMonth(date: Date, year: number, month: number): Date {
  const target = new Date(date);
  target.setFullYear(year, month, 1);
  target.setDate(Math.min(date.getDate(), endOfMonth(target).getDate()));

  return target;
}

export function getYearOptions(year: number, range: DateRange): number[] {
  const min = parseDate(range.min)?.getFullYear() ?? 1;
  const max = parseDate(range.max)?.getFullYear() ?? 9999;
  const center = Math.min(max, Math.max(min, year));
  const first = Math.max(min, center - YEAR_SPAN);
  const last = Math.min(max, center + YEAR_SPAN);

  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

function parseShorthand(text: string, format: DateFormat): string | null {
  return parseFormattedDate(padDateFields(text, format), format);
}

export function parseDateInput(input: string, format: DateFormat): string | null {
  const text = input.trim();
  const iso = parseFormattedDate(text, "YYYY-MM-DD");

  if (iso) return iso;

  const shorthand = parseShorthand(text, format === "YYYY-MM-DD" ? "DD.MM.YYYY" : format);

  if (shorthand || !/^[+\-\p{L}]/u.test(text)) return shorthand;

  const result = parseDateExpression(text, {
    today: getToday(),
    format,
    locale: navigator.language,
  });

  return result.ok && result.minute === undefined ? getDateKey(result.date) : null;
}
