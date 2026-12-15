import { useEffect, useRef } from "react";

import { isSameDay } from "../../../shared/calendarDate";
import type { WeekStart } from "../../../shared/calendarDate";
import type { TimeGridView } from "../calendar.types";
import { getVisibleDays } from "../utils/calendarPeriod";
import { getMinuteOfDay } from "../utils/timeGridLayout";
import { getTimeGridHourHeight } from "../utils/timeGridZoom";

export function useTimeGridScrollPosition(
  view: TimeGridView,
  anchorDate: Date,
  weekStart: WeekStart,
  startHour: number,
) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrolledViewRef = useRef<TimeGridView | null>(null);
  const previousStartHourRef = useRef(startHour);

  useEffect(() => {
    const container = scrollRef.current;
    const grid = container?.closest<HTMLElement>(".time-grid");
    if (!container || !grid) return;

    const hourHeight = getTimeGridHourHeight(grid);
    const previousStartHour = previousStartHourRef.current;
    previousStartHourRef.current = startHour;
    const gestureRoot = container.closest<HTMLElement>(".calendar-gestures");
    const savedScroll = Number(gestureRoot?.dataset.timeGridScrollTop);

    if (Number.isFinite(savedScroll)) {
      container.scrollTop = savedScroll;
      delete gestureRoot?.dataset.timeGridScrollTop;
    }

    if (scrolledViewRef.current !== null) {
      if (previousStartHour !== startHour) {
        container.scrollTop = Math.max(
          0,
          container.scrollTop + (previousStartHour - startHour) * hourHeight,
        );
      }

      scrolledViewRef.current = view;
      return () => {
        if (gestureRoot) gestureRoot.dataset.timeGridScrollTop = String(container.scrollTop);
      };
    }

    scrolledViewRef.current = view;
    const current = new Date();
    const todayVisible = getVisibleDays(anchorDate, view, weekStart).some((date) =>
      isSameDay(date, current),
    );
    const hour = todayVisible ? getMinuteOfDay(current) / 60 - 1 : 8;

    if (!Number.isFinite(savedScroll)) {
      container.scrollTop = hourHeight * Math.max(0, hour - startHour);
    }

    return () => {
      if (gestureRoot) gestureRoot.dataset.timeGridScrollTop = String(container.scrollTop);
    };
  }, [view, anchorDate, weekStart, startHour]);

  return scrollRef;
}
