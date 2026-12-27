import { calendarDateToLocalDate, isCalendarDate } from "../../../shared/calendarDate";
import { formatMinute } from "../../../shared/formatters";
import type { EventDraft } from "../../events/eventOverlay.types";
import {
  addCalendarDays,
  calendarDaysBetween,
  localDateTimeToIso,
} from "../../events/utils/eventDate";
import { formToEvent } from "../../events/utils/eventForm";
import type { EventFormValues } from "../../events/utils/eventForm";
import { MINUTES_PER_DAY, SLOT_DURATION_MINUTES, SNAP_MINUTES } from "./timeGridConfig";
import { FULL_DAY_RANGE, snapGridMinute } from "./timeGridGeometry";

export interface CalendarTimePoint {
  date: string;
  minute: number;
}

export interface TimedCalendarSelection {
  kind: "timed";
  start: CalendarTimePoint;
  end: CalendarTimePoint;
}

export interface AllDayCalendarSelection {
  kind: "all-day";
  startDate: string;
  endDateExclusive: string;
}

export type CalendarSelection = TimedCalendarSelection | AllDayCalendarSelection;

export interface CalendarSelectionSegment {
  minute: number;
  endMinute: number;
  first: boolean;
  last: boolean;
}

export function shiftTimePoint(point: CalendarTimePoint, minutes: number): CalendarTimePoint {
  const total = point.minute + minutes;
  const days = Math.floor(total / MINUTES_PER_DAY);

  return { date: addCalendarDays(point.date, days), minute: total - days * MINUTES_PER_DAY };
}

export function getTimePointOffset(from: CalendarTimePoint, to: CalendarTimePoint): number {
  return calendarDaysBetween(from.date, to.date) * MINUTES_PER_DAY + to.minute - from.minute;
}

export function getTimedSelection(
  origin: CalendarTimePoint,
  current: CalendarTimePoint,
  snap = SNAP_MINUTES,
): TimedCalendarSelection | null {
  const a = {
    date: origin.date,
    minute: snapGridMinute(origin.minute, "floor", FULL_DAY_RANGE, snap),
  };
  const b = {
    date: current.date,
    minute: snapGridMinute(current.minute, "floor", FULL_DAY_RANGE, snap),
  };

  if (!Number.isFinite(a.minute) || !Number.isFinite(b.minute)) {
    return null;
  }

  const [first, last] = getTimePointOffset(a, b) < 0 ? [b, a] : [a, b];

  return { kind: "timed", start: first, end: shiftTimePoint(last, snap) };
}

export function getSlotSelection(date: string, minute: number): TimedCalendarSelection {
  const start = { date, minute };

  return { kind: "timed", start, end: shiftTimePoint(start, SLOT_DURATION_MINUTES) };
}

export function getAllDaySelection(origin: string, current: string): AllDayCalendarSelection {
  const [first, last] = origin <= current ? [origin, current] : [current, origin];

  return { kind: "all-day", startDate: first, endDateExclusive: addCalendarDays(last, 1) };
}

export function getSelectionSegment(
  selection: TimedCalendarSelection,
  date: string,
): CalendarSelectionSegment | null {
  const dayStart = calendarDaysBetween(selection.start.date, date) * MINUTES_PER_DAY;
  const selectionEnd = getTimePointOffset({ date: selection.start.date, minute: 0 }, selection.end);
  const minute = Math.max(0, selection.start.minute - dayStart);
  const endMinute = Math.min(MINUTES_PER_DAY, selectionEnd - dayStart);

  if (endMinute <= minute) {
    return null;
  }

  return {
    minute,
    endMinute,
    first: date === selection.start.date,
    last: selectionEnd - dayStart <= MINUTES_PER_DAY,
  };
}

export function getAllDaySegment(
  selection: AllDayCalendarSelection,
  date: string,
): Pick<CalendarSelectionSegment, "first" | "last"> | null {
  if (date < selection.startDate || date >= selection.endDateExclusive) {
    return null;
  }

  return {
    first: date === selection.startDate,
    last: addCalendarDays(date, 1) === selection.endDateExclusive,
  };
}

export function isValidSelection(selection: CalendarSelection): boolean {
  try {
    if (selection.kind === "all-day") {
      return (
        isCalendarDate(selection.startDate) &&
        isCalendarDate(selection.endDateExclusive) &&
        selection.endDateExclusive > selection.startDate
      );
    }

    const { start, end } = selection;

    if (!Number.isFinite(start.minute) || !Number.isFinite(end.minute)) {
      return false;
    }

    return (
      Date.parse(localDateTimeToIso(end.date, formatMinute(end.minute))) >
      Date.parse(localDateTimeToIso(start.date, formatMinute(start.minute)))
    );
  } catch {
    return false;
  }
}

export function isSameSelection(
  first: CalendarSelection | null,
  second: CalendarSelection | null,
): boolean {
  if (!first || !second) {
    return first === second;
  }

  if (first.kind === "all-day" && second.kind === "all-day") {
    return (
      first.startDate === second.startDate && first.endDateExclusive === second.endDateExclusive
    );
  }

  return (
    first.kind === "timed" &&
    second.kind === "timed" &&
    first.start.date === second.start.date &&
    first.start.minute === second.start.minute &&
    first.end.date === second.end.date &&
    first.end.minute === second.end.minute
  );
}

export function selectionToDraft(selection: CalendarSelection): EventDraft {
  if (selection.kind === "all-day") {
    return {
      date: calendarDateToLocalDate(selection.startDate),
      endDate: calendarDateToLocalDate(addCalendarDays(selection.endDateExclusive, -1)),
      startTime: "09:00",
      endTime: "10:00",
      allDay: true,
    };
  }

  return {
    date: calendarDateToLocalDate(selection.start.date),
    endDate: calendarDateToLocalDate(selection.end.date),
    startTime: formatMinute(selection.start.minute),
    endTime: formatMinute(selection.end.minute),
  };
}

export const DRAFT_TITLE = "New event";

function parseMinute(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);

  return hours * 60 + minutes;
}

export function selectionFromForm(values: EventFormValues): CalendarSelection | null {
  try {
    formToEvent({ ...values, title: DRAFT_TITLE, location: "", description: "" });
  } catch {
    return null;
  }

  if (values.allDay) {
    return {
      kind: "all-day",
      startDate: values.date,
      endDateExclusive: addCalendarDays(values.endDate, 1),
    };
  }

  return {
    kind: "timed",
    start: { date: values.date, minute: parseMinute(values.startTime) },
    end: { date: values.endDate, minute: parseMinute(values.endTime) },
  };
}
