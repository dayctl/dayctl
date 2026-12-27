import { useCallback, useMemo, useState } from "react";

import { useWeekStart } from "../../../app/preferences/useWeekStart";
import type { CommandRegistry } from "../../../app/commands/command.types";
import type { CalendarView } from "../calendar.types";

import {
  addMonths,
  calendarDateToLocalDate,
  endOfMonth,
  getDateKey,
  getMonthGridDays,
  getToday,
  startOfMonth,
} from "../../../shared/calendarDate";
import { getVisibleDays, movePeriod } from "../utils/calendarPeriod";
import { CALENDAR_VIEWS, getViewCommand } from "../utils/calendarViews";
import type { CalendarVisibleRange } from "../utils/calendarViewport";
import { isSameCalendarVisibleRange } from "../utils/calendarViewport";

export function useCalendarNavigation(
  initialView: CalendarView = "month",
  initialDate: string | null = null,
) {
  const weekStart = useWeekStart();
  const [{ selectedDate, anchorDate }, setDates] = useState(() => {
    const date = initialDate ? calendarDateToLocalDate(initialDate) : getToday();

    return { selectedDate: date, anchorDate: date };
  });
  const [view, setViewState] = useState<CalendarView>(initialView);
  const [visibleRange, setVisibleRangeState] = useState<CalendarVisibleRange | null>(null);
  const [alignmentRevision, setAlignmentRevision] = useState(0);

  const requestAlignment = useCallback(() => {
    setAlignmentRevision((current) => current + 1);
  }, []);

  const setVisibleRange = useCallback((range: CalendarVisibleRange | null) => {
    setVisibleRangeState((current) =>
      isSameCalendarVisibleRange(current, range) ? current : range,
    );
  }, []);

  const setSelectedDate = useCallback(
    (next: Date | ((date: Date) => Date)) => {
      setVisibleRangeState(null);

      setDates((current) => {
        const date = typeof next === "function" ? next(current.selectedDate) : next;

        return {
          selectedDate: date,
          anchorDate: date,
        };
      });

      requestAlignment();
    },
    [requestAlignment],
  );

  const movePage = useCallback(
    (direction: -1 | 1, count = 1) => {
      setVisibleRangeState(null);

      setDates((current) => {
        let anchorDate = current.anchorDate;
        let selectedDate = current.selectedDate;

        const selectedIsInPeriod =
          view === "month"
            ? getDateKey(startOfMonth(selectedDate)) === getDateKey(startOfMonth(anchorDate))
            : getVisibleDays(anchorDate, view, weekStart).some(
                (day) => getDateKey(day) === getDateKey(selectedDate),
              );

        if (!selectedIsInPeriod) {
          selectedDate = anchorDate;
        }

        for (let step = 0; step < count; step++) {
          selectedDate = movePeriod(selectedDate, view, direction);
          anchorDate = movePeriod(anchorDate, view, direction);
        }

        return { selectedDate, anchorDate };
      });

      requestAlignment();
    },
    [view, weekStart, requestAlignment],
  );

  const scrollPage = useCallback(
    (direction: -1 | 1, count = 1) =>
      setDates((current) => {
        let anchorDate = current.anchorDate;
        for (let step = 0; step < count; step += 1) {
          anchorDate = movePeriod(anchorDate, view, direction);
        }
        return { ...current, anchorDate };
      }),
    [view],
  );

  const selectVisibleDate = useCallback(
    (date: Date) => {
      setDates((current) => {
        const visibleDays =
          view === "month"
            ? getMonthGridDays(current.anchorDate, weekStart)
            : getVisibleDays(current.anchorDate, view, weekStart);
        const dateKey = getDateKey(date);
        const visible = visibleDays.some((day) => getDateKey(day) === dateKey);

        return { selectedDate: date, anchorDate: visible ? current.anchorDate : date };
      });
    },
    [view, weekStart],
  );

  const setView = useCallback(
    (next: CalendarView) => {
      const range = visibleRange;

      setViewState(next);
      setVisibleRangeState(null);

      setDates((current) => {
        const selectedKey = getDateKey(current.selectedDate);

        const selectedIsVisible =
          range === null || (selectedKey >= range.startDate && selectedKey <= range.endDate);

        const target = selectedIsVisible
          ? current.selectedDate
          : (range?.referenceDate ?? current.anchorDate);

        return {
          selectedDate: target,
          anchorDate: target,
        };
      });

      requestAlignment();
    },
    [visibleRange, requestAlignment],
  );

  const commands = useMemo<CommandRegistry>(
    () => ({
      "calendar.today": {
        execute: () => setSelectedDate(getToday()),
      },

      "calendar.nextMonth": {
        execute: (count = 1) => setSelectedDate((date) => addMonths(date, count)),
      },

      "calendar.previousMonth": {
        execute: (count = 1) => setSelectedDate((date) => addMonths(date, -count)),
      },

      "calendar.startOfMonth": {
        execute: () => setSelectedDate(startOfMonth),
      },

      "calendar.endOfMonth": {
        execute: () => setSelectedDate(endOfMonth),
      },

      "calendar.nextPeriod": {
        execute: (count) => movePage(1, count),
      },

      "calendar.previousPeriod": {
        execute: (count) => movePage(-1, count),
      },

      ...Object.fromEntries(
        CALENDAR_VIEWS.map(({ value }) => [
          getViewCommand(value),
          { selected: value === view, execute: () => setView(value) },
        ]),
      ),
      "calendar.view": {
        options: () =>
          CALENDAR_VIEWS.map(({ value, label }) => ({
            value: String(value),
            label,
            selected: value === view,
          })),
        execute: (_, name) => {
          const next = CALENDAR_VIEWS.find(({ value }) => String(value) === name);

          if (next) setView(next.value);
        },
      },
    }),
    [view, setView, setSelectedDate, movePage],
  );

  return {
    selectedDate,
    anchorDate,
    visibleRange,
    setVisibleRange,
    setSelectedDate,
    movePage,
    scrollPage,
    selectVisibleDate,
    view,
    setView,
    alignmentRevision,
    commands,
  };
}
