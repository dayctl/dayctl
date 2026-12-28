import type { CommandRegistry } from "../../../app/commands/command.types";
import { addMonths, endOfMonth, getToday, startOfMonth } from "../../../shared/calendarDate";
import type { CalendarView } from "../calendar.types";
import { CALENDAR_VIEWS, getViewCommand } from "./calendarViews";

interface NavigationCommandContext {
  view: CalendarView;
  setView: (view: CalendarView) => void;
  setSelectedDate: (next: Date | ((date: Date) => Date)) => void;
  movePage: (direction: -1 | 1, count?: number) => void;
}

export function createNavigationCommands({
  view,
  setView,
  setSelectedDate,
  movePage,
}: NavigationCommandContext): CommandRegistry {
  return {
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
  };
}
