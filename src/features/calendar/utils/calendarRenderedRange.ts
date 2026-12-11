import type { EventDateWindow } from "../../events/event.types";
import type { CalendarView } from "../calendar.types";
import { addDays, getDateKey, getMonthGridDays } from "../../../shared/calendarDate";
import type { WeekStart } from "../../../shared/calendarDate";
import { getPeriodPages, getVisibleDays } from "./calendarPeriod";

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
