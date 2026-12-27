import { useContext, useMemo } from "react";

import type { CSSProperties } from "react";

import type { CalendarEvent } from "../../../events/event.types";
import { getDateKey } from "../../../../shared/calendarDate";
import { formatFullCalendarDate } from "../../../../shared/formatters";
import { useDateFormat } from "../../../../app/preferences/useDateFormat";
import type { CalendarSelection } from "../../utils/calendarSelection";
import { getAllDaySegment } from "../../utils/calendarSelection";
import { useCalendarDraft } from "../CalendarDraft/calendarDraftContext";
import { getMonthWeekLayout } from "../../utils/monthWeekLayout";
import { MonthViewWeekEvents } from "../MonthView/MonthViewWeekEvents";
import { EventEditorContext } from "../../../events/components/EventOverlay/eventEditorContext";
import { useCalendarColorStyle } from "../../../calendars/calendarColorContext";
import { CalendarDraftTitle } from "../CalendarDraft/CalendarDraftTitle";

interface TimeGridAllDayRowProps {
  days: readonly Date[];
  now: Date;
  eventsByDate: ReadonlyMap<string, readonly CalendarEvent[]>;
  selection: CalendarSelection | null;
  selectedEventId: string | null;
  onSelectEvent: (event: CalendarEvent, date: Date, edit?: boolean) => void;
  onShowMore: (date: Date) => void;
}

export function TimeGridAllDayRow({
  days,
  now,
  eventsByDate,
  selection,
  selectedEventId,
  onSelectEvent,
  onShowMore,
}: TimeGridAllDayRowProps) {
  const dateFormat = useDateFormat();
  const active = useCalendarDraft(selection);
  const editor = useContext(EventEditorContext);
  const draftColor = useCalendarColorStyle(editor?.values?.calendarId);
  const allDay = useMemo(
    () =>
      days.map((date) => ({
        date,
        events: (eventsByDate.get(getDateKey(date)) ?? []).filter((event) => event.allDay),
      })),
    [days, eventsByDate],
  );
  const activeDraft = active?.kind === "all-day" ? active : null;
  const layout = useMemo(() => getMonthWeekLayout(allDay, activeDraft), [allDay, activeDraft]);
  const draftSegments =
    active?.kind === "all-day"
      ? days.flatMap((date, index) => {
          const segment = getAllDaySegment(active, getDateKey(date));
          return segment ? [{ index, segment }] : [];
        })
      : [];
  const lanes = Math.max(
    0,
    ...layout.events.map((event) => event.lane + 1),
    layout.draftLane === null ? 0 : layout.draftLane + 1,
  );
  const draftFirst = draftSegments[0];
  const draftLast = draftSegments[draftSegments.length - 1];

  return (
    <div
      className="time-grid__all-day"
      data-overflow={layout.hiddenCounts.some(Boolean)}
      style={{ "--all-day-lanes": lanes } as CSSProperties}
      aria-label="All-day events"
    >
      {days.map((date, index) => (
        <div
          key={getDateKey(date)}
          className="time-grid__all-day-day"
          role="group"
          data-gesture="allday"
          data-date={getDateKey(date)}
          aria-label={`All-day events for ${formatFullCalendarDate(date, dateFormat)}`}
        >
          {layout.hiddenCounts[index] > 0 && (
            <button
              type="button"
              className="time-grid__all-day-more"
              aria-label={`${layout.hiddenCounts[index]} more events on ${formatFullCalendarDate(date, dateFormat)}`}
              onClick={() => onShowMore(date)}
            >
              +{layout.hiddenCounts[index]} more
            </button>
          )}
        </div>
      ))}
      <MonthViewWeekEvents
        days={days}
        now={now}
        events={layout.events}
        selectedEventId={selectedEventId}
        onSelectEvent={onSelectEvent}
        className="time-grid__all-day-events"
      />
      {draftFirst && draftLast && (
        <div className="time-grid__all-day-draft" aria-hidden="true">
          <div
            className="calendar-draft-chip"
            data-event-draft={!selection || undefined}
            data-first={draftFirst.segment.first}
            data-last={draftLast.segment.last}
            data-date={getDateKey(days[draftFirst.index])}
            data-end-date={getDateKey(days[draftLast.index])}
            style={{
              ...draftColor,
              gridColumn: `${draftFirst.index + 1} / ${draftLast.index + 2}`,
              gridRow: layout.draftLane === null ? 1 : layout.draftLane + 1,
            }}
          >
            {!selection && <CalendarDraftTitle />}
          </div>
        </div>
      )}
    </div>
  );
}
