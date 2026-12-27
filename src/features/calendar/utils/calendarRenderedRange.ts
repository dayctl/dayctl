import type { CalendarEvent, EventDateWindow } from "../../events/event.types";
import type { CalendarView } from "../calendar.types";
import {
  addDays,
  calendarDateToLocalDate,
  getDateKey,
  getMonthGridDays,
} from "../../../shared/calendarDate";
import type { WeekStart } from "../../../shared/calendarDate";
import { getPeriodPages, getVisibleDays } from "./calendarPeriod";

export const TIMELINE_DAYS = 92;
export const TIMELINE_MAX_DAYS = 732;

export function getRenderedWindow(
  selectedDate: Date,
  anchorDate: Date,
  view: CalendarView,
  weekStart: WeekStart,
): EventDateWindow {
  const days = getPeriodPages(selectedDate, anchorDate, view, weekStart).flatMap((page) =>
    view === "month"
      ? getMonthGridDays(page.anchor, weekStart)
      : getVisibleDays(page.anchor, view, weekStart),
  );

  return {
    startDate: getDateKey(days[0]),
    endDate: getDateKey(addDays(days[days.length - 1], 1)),
  };
}

export function getStartWindow(event: CalendarEvent): EventDateWindow {
  const startDate = event.allDay ? event.startsAt : getDateKey(new Date(event.startsAt));

  return { startDate, endDate: getDateKey(addDays(calendarDateToLocalDate(startDate), 1)) };
}

export function getTimelineWindow(
  selectedDate: Date,
  extendedEndDate: string | null,
): EventDateWindow {
  const baseEnd = getDateKey(addDays(selectedDate, TIMELINE_DAYS));
  const limit = getDateKey(addDays(selectedDate, TIMELINE_MAX_DAYS));
  const requestedEnd = extendedEndDate && extendedEndDate > baseEnd ? extendedEndDate : baseEnd;

  return {
    startDate: getDateKey(selectedDate),
    endDate: requestedEnd < limit ? requestedEnd : limit,
  };
}

export function getLaterTimelineEnd(window: EventDateWindow): string {
  return getDateKey(addDays(calendarDateToLocalDate(window.endDate), TIMELINE_DAYS));
}
