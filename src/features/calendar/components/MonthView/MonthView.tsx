import { memo, useCallback, useRef } from "react";
import type { KeyboardEvent } from "react";

import { getDateForKey } from "../../../../shared/dateKeys";
import { useWeekStart } from "../../../../app/preferences/useWeekStart";
import { getWeekdays } from "../../../../shared/weekdays";
import type { CalendarEvent } from "../../../events/event.types";
import type { CalendarSelection } from "../../utils/calendarSelection";
import { CalendarPager } from "../CalendarPager/CalendarPager";
import { useCurrentTime } from "../../../../shared/useCurrentTime";
import { MonthViewPage } from "./MonthViewPage";
import { getPeriodPages } from "../../utils/calendarPeriod";
import { getPageSelectedDate } from "../../utils/calendarPeriod";
import "./MonthView.css";
import "./MonthViewEvents.css";

interface MonthViewProps {
  selectedDate: Date;
  anchorDate?: Date;
  events: readonly CalendarEvent[];
  selectedEventId: string | null;
  selection: CalendarSelection | null;
  cursorEnabled: boolean;
  onSelectDate: (date: Date) => void;
  onCreateEvent: (date: Date) => void;
  onSelectEvent: (event: CalendarEvent, date: Date, edit?: boolean) => void;
  onShowMore: () => void;
}

export const MonthView = memo(function MonthView({
  selectedDate,
  anchorDate = selectedDate,
  events,
  onSelectDate,
  ...dayProps
}: MonthViewProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const weekStart = useWeekStart();
  const now = useCurrentTime();
  const pages = getPeriodPages(selectedDate, anchorDate, "month", weekStart);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>, date: Date) => {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }

      const target = getDateForKey(date, event.key, event.shiftKey, weekStart);

      if (!target) {
        return;
      }

      event.preventDefault();
      onSelectDate(target);

      requestAnimationFrame(() => {
        gridRef.current
          ?.querySelector<HTMLButtonElement>(
            ':is([data-pager-visible="true"], [data-pager-current]) [data-focus-fallback][aria-pressed="true"]',
          )
          ?.focus({ preventScroll: true });
      });
    },
    [onSelectDate, weekStart],
  );

  return (
    <section
      className="month-view flex min-h-0 min-w-0 w-full flex-1 flex-col overflow-hidden bg-background"
      aria-label="Month calendar"
    >
      <div ref={gridRef} className="flex min-h-0 min-w-0 flex-1 flex-col">
        <CalendarPager pages={pages} className="month-view__pager flex flex-1 flex-col">
          {(page) => (
            <div className="month-view__page">
              <div
                className="month-view__weekdays grid shrink-0 select-none py-1 text-center text-xs font-medium text-secondary"
                aria-hidden="true"
              >
                {getWeekdays(weekStart).map((day) => (
                  <span key={day.long}>{day.short}</span>
                ))}
              </div>

              <MonthViewPage
                {...dayProps}
                periodKey={page.key}
                events={events}
                now={now}
                selectedDate={getPageSelectedDate(page)}
                onSelectDate={onSelectDate}
                onKeyDown={handleKeyDown}
              />
            </div>
          )}
        </CalendarPager>
      </div>
    </section>
  );
});
