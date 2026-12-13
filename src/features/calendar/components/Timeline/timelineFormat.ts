import {
  addDays,
  calendarDateToLocalDate,
  getToday,
  isSameDay,
} from "../../../../shared/calendarDate";
import { formatClockTime } from "../../../../shared/formatters";
import type { TimeFormat } from "../../../../shared/formatters";
import { DEFAULT_DATE_FORMAT, formatLocalDate } from "../../../../shared/dateFormat";
import type { DateFormat } from "../../../../shared/dateFormat";
import type { CalendarEvent } from "../../../events/event.types";
import { addCalendarDays } from "../../../events/utils/eventDate";

const dayFormatter = new Intl.DateTimeFormat("en", {
  weekday: "long",
  month: "short",
  day: "numeric",
});

export function formatTimelineDay(
  date: Date,
  today = getToday(),
  dateFormat: DateFormat = DEFAULT_DATE_FORMAT,
): string {
  if (isSameDay(date, today)) {
    return `Today, ${formatLocalDate(date, dateFormat)}`;
  }

  if (isSameDay(date, addDays(today, 1))) {
    return `Tomorrow, ${formatLocalDate(date, dateFormat)}`;
  }

  return dayFormatter.format(date);
}

export function formatEventRange(
  event: CalendarEvent,
  format: TimeFormat,
  dateFormat: DateFormat = DEFAULT_DATE_FORMAT,
): string {
  if (event.allDay) {
    const lastDate = addCalendarDays(event.endsAt, -1);

    if (event.startsAt === lastDate) {
      return "All day";
    }

    const start = calendarDateToLocalDate(event.startsAt);
    const end = calendarDateToLocalDate(lastDate);

    return `All day · ${formatLocalDate(start, dateFormat)} – ${formatLocalDate(end, dateFormat)}`;
  }

  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);

  if (isSameDay(start, end)) {
    return `${formatClockTime(start, format)} – ${formatClockTime(end, format)}`;
  }

  return `${formatLocalDate(start, dateFormat)} ${formatClockTime(start, format)} – ${formatLocalDate(end, dateFormat)} ${formatClockTime(end, format)}`;
}
