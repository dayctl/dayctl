import { useMemo } from "react";

import type { CalendarEvent } from "../../events/event.types";
import { indexEventsByDate } from "../../events/utils/eventRange";
import { getPeriodDays } from "../utils/calendarPeriod";
import type { CalendarView } from "../calendar.types";
import type { WeekStart } from "../../../shared/calendarDate";

export function useCalendarPeriodEvents(
  periodKey: string,
  view: CalendarView,
  weekStart: WeekStart,
  events: readonly CalendarEvent[],
) {
  const days = useMemo(
    () => getPeriodDays(periodKey, view, weekStart),
    [periodKey, view, weekStart],
  );
  const eventIndex = useMemo(() => indexEventsByDate(events, days), [days, events]);
  return { days, eventIndex };
}
