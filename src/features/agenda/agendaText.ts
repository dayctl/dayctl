import { addDays, isSameDay } from "../../shared/calendarDate";
import { formatLocalDate } from "../../shared/dateFormat";
import type { DateFormat } from "../../shared/dateFormat";
import { formatClockTime, formatFullCalendarDate } from "../../shared/formatters";
import type { TimeFormat } from "../../shared/formatters";
import { WEEKDAYS } from "../../shared/weekdays";
import type { CalendarEvent } from "../events/event.types";
import type { AgendaSection } from "./agendaSections";

const MINUTE_MS = 60_000;

export interface AgendaTextOptions {
  now: Date;
  dateFormat: DateFormat;
  timeFormat: TimeFormat;
}

function formatLength(milliseconds: number): string {
  const minutes = Math.max(1, Math.ceil(milliseconds / MINUTE_MS));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;

  return [hours > 0 && `${hours} h`, rest > 0 && `${rest} min`].filter(Boolean).join(" ");
}

function formatMoment(time: Date, reference: Date, options: AgendaTextOptions, isEnd = false) {
  const day = isEnd ? new Date(time.getTime() - 1) : time;
  const clock = formatClockTime(time, options.timeFormat);

  if (isSameDay(day, reference)) return clock;
  if (isSameDay(time, addDays(options.now, 1))) return `tomorrow ${clock}`;

  return time < addDays(options.now, 7)
    ? `${WEEKDAYS[(time.getDay() + 6) % 7].short} ${clock}`
    : `${formatLocalDate(time, options.dateFormat)} ${clock}`;
}

export function describeSection(
  { kind, date }: AgendaSection,
  { now, dateFormat }: AgendaTextOptions,
): string {
  if (kind === "now") return "Now";
  if (kind === "next") return "Up next";
  if (isSameDay(date, now)) return "Today";

  return isSameDay(date, addDays(now, 1)) ? "Tomorrow" : formatFullCalendarDate(date, dateFormat);
}

export function describeEventTime(
  event: CalendarEvent,
  { kind, date }: AgendaSection,
  options: AgendaTextOptions,
): string {
  if (event.allDay) return "All day";

  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);

  if (kind === "now") return `Until ${formatMoment(end, date, options, true)}`;

  const text = `${formatMoment(start, date, options)} – ${formatMoment(end, start, options, true)}`;

  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function describeEventCountdown(
  event: CalendarEvent,
  { kind }: AgendaSection,
  now: Date,
): string | null {
  if (kind === "now") return `${formatLength(Date.parse(event.endsAt) - now.getTime())} left`;
  if (kind === "next") return `in ${formatLength(Date.parse(event.startsAt) - now.getTime())}`;

  return null;
}

export function getEventProgress({ startsAt, endsAt }: CalendarEvent, now: Date): number {
  const start = Date.parse(startsAt);
  const length = Date.parse(endsAt) - start;

  return length > 0 ? Math.min(1, Math.max(0, (now.getTime() - start) / length)) : 1;
}
