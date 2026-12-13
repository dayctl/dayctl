import { isCalendarDate } from "./calendarDate";

export const DATE_FORMATS = [
  "DD.MM.YYYY",
  "MM.DD.YYYY",
  "YYYY.MM.DD",
  "DD/MM/YYYY",
  "MM/DD/YYYY",
  "YYYY/MM/DD",
  "DD-MM-YYYY",
  "MM-DD-YYYY",
  "YYYY-MM-DD",
] as const;

export type DateFormat = (typeof DATE_FORMATS)[number];

export const DEFAULT_DATE_FORMAT: DateFormat = "DD.MM.YYYY";

type DateToken = "YYYY" | "MM" | "DD";

const DATE_TOKEN_PATTERN = /YYYY|MM|DD/g;

function describeDateFormat(format: DateFormat) {
  const separator = format.replace(DATE_TOKEN_PATTERN, "").charAt(0);

  return { separator, tokens: format.split(separator) as DateToken[] };
}

export function formatCalendarDate(value: string, format: DateFormat): string {
  if (!isCalendarDate(value)) {
    throw new Error("Invalid calendar date.");
  }

  const [year, month, day] = value.split("-");
  const parts: Record<DateToken, string> = { YYYY: year, MM: month, DD: day };

  return format.replace(DATE_TOKEN_PATTERN, (token) => parts[token as DateToken]);
}

export function parseFormattedDate(value: string, format: DateFormat): string | null {
  const { separator, tokens } = describeDateFormat(format);
  const fields = value.split(separator);
  const matches =
    fields.length === tokens.length &&
    fields.every((field, index) => field.length === tokens[index].length && /^\d+$/.test(field));

  if (!matches) {
    return null;
  }

  const parts = Object.fromEntries(tokens.map((token, index) => [token, fields[index]]));
  const iso = `${parts.YYYY}-${parts.MM}-${parts.DD}`;

  return isCalendarDate(iso) ? iso : null;
}

export function padDateFields(value: string, format: DateFormat): string {
  const { separator, tokens } = describeDateFormat(format);

  return value
    .split(separator)
    .map((field, index) => (tokens[index] === "YYYY" ? field : field.padStart(2, "0")))
    .join(separator);
}

export function formatLocalDate(date: Date, format: DateFormat): string {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return formatCalendarDate(`${year}-${month}-${day}`, format);
}
