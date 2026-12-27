import type { CalendarView, TimeGridView } from "../calendar.types";

import {
  addDays,
  addMonths,
  calendarDateToLocalDate,
  getDateKey,
  getMonthGridDays,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
} from "../../../shared/calendarDate";
import type { WeekStart } from "../../../shared/calendarDate";

const monthFormatter = new Intl.DateTimeFormat("en", {
  month: "long",
  year: "numeric",
});

const dayFormatter = new Intl.DateTimeFormat("en", {
  month: "long",
  day: "numeric",
  year: "numeric",
});

const rangeFormatter = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

export function getDayCount(view: TimeGridView): number {
  if (view === "day") {
    return 1;
  }

  return view === "week" ? 7 : view;
}

export function getVisibleDays(anchor: Date, view: TimeGridView, weekStart: WeekStart = 1): Date[] {
  const start = view === "week" ? startOfWeek(anchor, weekStart) : anchor;

  return Array.from({ length: getDayCount(view) }, (_, index) => addDays(start, index));
}

export function getPeriodDays(key: string, view: CalendarView, weekStart: WeekStart = 1): Date[] {
  const date = calendarDateToLocalDate(key);
  return view === "month"
    ? getMonthGridDays(date, weekStart)
    : getVisibleDays(date, view, weekStart);
}

export function movePeriod(date: Date, view: CalendarView, direction: -1 | 1): Date {
  return view === "month"
    ? addMonths(date, direction)
    : addDays(date, direction * getDayCount(view));
}

export function getCalendarPeriodLabel(
  date: Date,
  view: CalendarView,
  weekStart: WeekStart = 1,
): string {
  if (view === "month") {
    return monthFormatter.format(date);
  }

  if (view === "day") {
    return dayFormatter.format(date);
  }

  const days = getVisibleDays(date, view, weekStart);

  return rangeFormatter.formatRange(days[0], days[days.length - 1]);
}

const titleFormatters = {
  month: new Intl.DateTimeFormat("en", { month: "long" }),
  day: new Intl.DateTimeFormat("en", { month: "long", day: "numeric" }),
  shortMonth: new Intl.DateTimeFormat("en", { month: "short" }),
};

export interface CalendarPeriodTitle {
  title: string;
  year: string;
}

export function getCalendarPeriodTitle(start: Date, end: Date): CalendarPeriodTitle {
  const year = String(end.getFullYear());

  if (isSameDay(start, end)) return { title: titleFormatters.day.format(end), year };
  if (isSameMonth(start, end)) return { title: titleFormatters.month.format(end), year };

  const first = titleFormatters.shortMonth.format(start);
  const last = titleFormatters.shortMonth.format(end);
  const startYear = start.getFullYear() === end.getFullYear() ? "" : ` ${start.getFullYear()}`;

  return { title: `${first}${startYear} – ${last}`, year };
}

export function getPeriodPages(
  selectedDate: Date,
  anchorDate: Date,
  view: CalendarView,
  weekStart: WeekStart = 1,
) {
  return ([-1, 0, 1] as const).map((offset) => {
    const selected = selectedDate;
    const anchor = offset ? movePeriod(anchorDate, view, offset) : anchorDate;
    const start =
      view === "month"
        ? startOfMonth(anchor)
        : view === "week"
          ? startOfWeek(anchor, weekStart)
          : anchor;

    const days =
      view === "month"
        ? getMonthGridDays(anchor, weekStart)
        : getVisibleDays(anchor, view, weekStart);

    return {
      offset,
      key: getDateKey(start),
      anchor,
      selected,
      firstDate: getDateKey(days[0]),
      dayCount: days.length,
      columnCount: view === "month" ? 7 : days.length,
    };
  });
}

export type CalendarPeriodPage = ReturnType<typeof getPeriodPages>[number];

export function getPageSelectedDate(page: CalendarPeriodPage): Date | null {
  const key = getDateKey(page.selected);
  const end = getDateKey(addDays(calendarDateToLocalDate(page.firstDate), page.dayCount - 1));
  return key >= page.firstDate && key <= end ? page.selected : null;
}
