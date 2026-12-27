import { calendarDateToLocalDate, isSameDay } from "../../shared/calendarDate";
import { formatLocalDate } from "../../shared/dateFormat";
import type { DateFormat } from "../../shared/dateFormat";
import { formatClockTime } from "../../shared/formatters";
import type { TimeFormat } from "../../shared/formatters";
import type { ReminderDelivery } from "../../platform/tauri/reminders";

const MINUTE_MS = 60_000;

interface ReminderTextOptions {
  now: Date;
  dateFormat: DateFormat;
  timeFormat: TimeFormat;
}

function formatDistance(start: Date, now: Date): string | null {
  const minutes = Math.ceil((start.getTime() - now.getTime()) / MINUTE_MS);
  const distance = Math.abs(minutes);

  if (distance === 0) return "now";
  if (distance >= 24 * 60) return null;

  const hours = Math.floor(distance / 60);
  const length = hours > 0 ? `${hours} h` : `${distance} min`;

  return minutes > 0 ? `in ${length}` : `started ${length} ago`;
}

export function describeReminder(
  { allDay, startsAt }: Pick<ReminderDelivery, "allDay" | "startsAt">,
  { now, dateFormat, timeFormat }: ReminderTextOptions,
): string {
  const start = allDay ? calendarDateToLocalDate(startsAt) : new Date(startsAt);
  const day = isSameDay(start, now) ? null : formatLocalDate(start, dateFormat);

  if (allDay) return `${day ?? "Today"}, all day`;

  return [day, formatClockTime(start, timeFormat), formatDistance(start, now)]
    .filter(Boolean)
    .join(", ");
}
