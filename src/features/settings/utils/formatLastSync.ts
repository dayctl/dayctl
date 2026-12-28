import { addDays, getDateKey } from "../../../shared/calendarDate";

import { formatCalendarDate } from "../../../shared/dateFormat";
import type { DateFormat } from "../../../shared/dateFormat";

import { formatClockTime } from "../../../shared/formatters";
import type { TimeFormat } from "../../../shared/formatters";

export function formatLastSyncTimestamp(
  value: string,
  dateFormat: DateFormat,
  timeFormat: TimeFormat,
): string {
  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return "Unknown";
  }

  return `${formatCalendarDate(
    getDateKey(date),
    dateFormat,
  )}, ${formatClockTime(date, timeFormat)}`;
}

export function formatLastSync(
  value: string,
  dateFormat: DateFormat,
  timeFormat: TimeFormat,
  now = new Date(),
): string {
  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return "Unknown";
  }

  const dateKey = getDateKey(date);
  const todayKey = getDateKey(now);
  const yesterdayKey = getDateKey(addDays(now, -1));
  const time = formatClockTime(date, timeFormat);

  if (dateKey === todayKey) {
    return `today at ${time}`;
  }

  if (dateKey === yesterdayKey) {
    return `yesterday at ${time}`;
  }

  return formatLastSyncTimestamp(value, dateFormat, timeFormat);
}
