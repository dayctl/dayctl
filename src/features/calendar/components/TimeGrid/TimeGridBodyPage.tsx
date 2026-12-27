import { memo, useMemo } from "react";

import { addDays, getDateKey, isSameDay } from "../../../../shared/calendarDate";
import type { CalendarEvent } from "../../../events/event.types";
import type { CalendarSelection, TimedCalendarSelection } from "../../utils/calendarSelection";
import { layoutDayEvents } from "../../utils/timeGridLayout";
import type { TimeGridInteraction } from "./timeGrid.types";
import { TimeGridDayColumn } from "./TimeGridDayColumn";
import type { TimeGridRange } from "../../utils/timeGridGeometry";
import type { TimeGridView } from "../../calendar.types";
import type { WeekStart } from "../../../../shared/calendarDate";
import { useCalendarPeriodEvents } from "../../hooks/useCalendarPeriodEvents";

interface TimeGridBodyPageProps extends TimeGridInteraction {
  periodKey: string;
  view: TimeGridView;
  weekStart: WeekStart;
  events: readonly CalendarEvent[];
  now: Date;
  selectedDate: Date | null;
  slot: TimedCalendarSelection | null;
  selection: CalendarSelection | null;
  cursorMinute: number | null;
  selectedEventId: string | null;
  onCreateEvent: (date: Date, startMinute: number) => void;
  onSelectEvent: (event: CalendarEvent, date: Date, edit?: boolean) => void;
  range: TimeGridRange;
}

function eventCoversDate(event: CalendarEvent, date: Date) {
  return new Date(event.startsAt) < addDays(date, 1) && new Date(event.endsAt) > date;
}

function TimeGridBodyPageContent({
  periodKey,
  view,
  weekStart,
  events,
  now,
  selectedDate,
  dragPreview,
  ...columnProps
}: TimeGridBodyPageProps) {
  const { days, eventIndex } = useCalendarPeriodEvents(periodKey, view, weekStart, events);
  const { startMinute, endMinute } = columnProps.range;

  const range = useMemo<TimeGridRange>(
    () => ({
      startMinute,
      endMinute,
    }),
    [startMinute, endMinute],
  );

  const layouts = useMemo(
    () =>
      days.map((date) =>
        layoutDayEvents(date, eventIndex.byDate.get(getDateKey(date)) ?? [], range),
      ),
    [days, eventIndex, range],
  );

  return (
    <div className="time-grid__days">
      {days.map((date, index) => (
        <TimeGridDayColumn
          {...columnProps}
          key={getDateKey(date)}
          dragPreview={dragPreview && eventCoversDate(dragPreview, date) ? dragPreview : null}
          range={range}
          date={date}
          now={now}
          selected={selectedDate !== null && isSameDay(date, selectedDate)}
          items={layouts[index]}
        />
      ))}
    </div>
  );
}

export const TimeGridBodyPage = memo(TimeGridBodyPageContent);
