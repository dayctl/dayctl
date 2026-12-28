import { useWeekStart } from "../../../../app/preferences/useWeekStart";
import { memo, useContext, useLayoutEffect, useRef } from "react";
import type { CSSProperties } from "react";
import type { CalendarEvent } from "../../../events/event.types";
import type { TimeGridView } from "../../calendar.types";
import { useCurrentTime } from "../../../../shared/useCurrentTime";
import type { CalendarSelection, TimedCalendarSelection } from "../../utils/calendarSelection";
import { getDayCount, getPageSelectedDate, getPeriodPages } from "../../utils/calendarPeriod";
import { CalendarPager } from "../CalendarPager/CalendarPager";
import { TimeGridBodyPage } from "./TimeGridBodyPage";
import type { TimeGridInteraction } from "./timeGrid.types";
import { TimeGridHeaderPage } from "./TimeGridHeaderPage";
import { TimeGridHours } from "./TimeGridHours";
import { TimeGridVisibleHours } from "./TimeGridVisibleHours";
import { useVisibleHours } from "../../../../app/preferences/useVisibleHours";
import { EventHintsContext } from "../../context/eventHintsContext";
import { CalendarEventPreviewProvider } from "../CalendarEventPreview/CalendarEventPreviewProvider";
import { useTimeGridScrollPosition } from "../../hooks/useTimeGridScrollPosition";
import "./TimeGrid.css";
import "./TimeGridEvents.css";
import "./TimeGridManipulation.css";
import "./TimeGridEventText.css";
import "./TimeGridCursor.css";

interface TimeGridProps extends Partial<TimeGridInteraction> {
  view: TimeGridView;
  anchorDate?: Date;
  selectedDate: Date;
  slot?: TimedCalendarSelection | null;
  selection?: CalendarSelection | null;
  cursorMinute?: number | null;
  events: readonly CalendarEvent[];
  onSelectDate: (date: Date) => void;
  onCreateEvent: (date: Date, startMinute: number) => void;
  onSelectEvent: (event: CalendarEvent, date: Date, edit?: boolean) => void;
  onShowMore: (date: Date) => void;
  selectedEventId: string | null;
}

export const TimeGrid = memo(function TimeGrid({
  view,
  selectedDate,
  anchorDate = selectedDate,
  slot = null,
  selection = null,
  cursorMinute = null,
  events,
  onSelectDate,
  onCreateEvent,
  onSelectEvent,
  onShowMore,
  selectedEventId,
  dragPreview = null,
  draggingEventId = null,
  resizeEventId = null,
}: TimeGridProps) {
  const headerRef = useRef<HTMLDivElement>(null);
  const headerHeightRef = useRef(0);

  const now = useCurrentTime();
  const weekStart = useWeekStart();
  const pages = getPeriodPages(selectedDate, anchorDate, view, weekStart);
  const periodKey = pages[1].key;

  const range = useVisibleHours();
  const scrollRef = useTimeGridScrollPosition(view, anchorDate, weekStart, range.startHour);
  const eventHints = useContext(EventHintsContext);

  const previewDisabled =
    Boolean(eventHints?.active) ||
    draggingEventId !== null ||
    resizeEventId !== null ||
    dragPreview !== null;

  const previewResetKey = JSON.stringify([
    periodKey,
    view,
    range.startHour,
    range.endHour,
    selectedEventId,
  ]);
  useLayoutEffect(() => {
    const height = headerRef.current?.offsetHeight ?? 0;
    const previous = headerHeightRef.current;
    headerHeightRef.current = height;

    if (scrollRef.current && previous && height !== previous) {
      scrollRef.current.scrollTop += height - previous;
    }
  }, [periodKey, events, view, scrollRef]);

  return (
    <CalendarEventPreviewProvider
      events={events}
      disabled={previewDisabled}
      resetKey={previewResetKey}
    >
      <section
        className="time-grid flex min-h-0 min-w-0 flex-1 flex-col bg-background"
        data-view={view}
        data-days={getDayCount(view)}
        style={{ "--time-grid-columns": getDayCount(view) } as CSSProperties}
        aria-label={
          typeof view === "number"
            ? `${view} day calendar`
            : `${view === "day" ? "Day" : "Week"} calendar`
        }
      >
        <div
          ref={scrollRef}
          className="time-grid__scroll relative min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain"
        >
          <div className="time-grid__content min-h-full min-w-0">
            <div ref={headerRef} className="time-grid__header sticky top-0 z-10 bg-background">
              <div className="time-grid__all-day-label" aria-hidden="true">
                all-day
              </div>
              <CalendarPager pages={pages} className="time-grid__header-pager">
                {(page) => (
                  <TimeGridHeaderPage
                    periodKey={page.key}
                    view={view}
                    weekStart={weekStart}
                    events={events}
                    now={now}
                    selectedDate={getPageSelectedDate(page)}
                    selection={selection}
                    selectedEventId={selectedEventId}
                    onSelectDate={onSelectDate}
                    onSelectEvent={onSelectEvent}
                    onShowMore={onShowMore}
                  />
                )}
              </CalendarPager>
              <TimeGridVisibleHours anchorDate={anchorDate} view={view} events={events} />
            </div>

            <div className="time-grid__body">
              <TimeGridHours startHour={range.startHour} hourCount={range.hourCount} />

              <CalendarPager pages={pages} className="time-grid__body-pager">
                {(page) => (
                  <TimeGridBodyPage
                    periodKey={page.key}
                    view={view}
                    weekStart={weekStart}
                    events={events}
                    now={now}
                    selectedDate={getPageSelectedDate(page)}
                    slot={slot}
                    selection={selection}
                    cursorMinute={cursorMinute}
                    selectedEventId={selectedEventId}
                    onCreateEvent={onCreateEvent}
                    onSelectEvent={onSelectEvent}
                    dragPreview={dragPreview}
                    draggingEventId={draggingEventId}
                    resizeEventId={resizeEventId}
                    range={range}
                  />
                )}
              </CalendarPager>
            </div>
          </div>
        </div>
      </section>
    </CalendarEventPreviewProvider>
  );
});
