import { memo } from "react";

import type { CalendarEvent } from "../../../events/event.types";
import type { CalendarSelection } from "../../utils/calendarSelection";
import type { TimeGridView } from "../../calendar.types";
import type { WeekStart } from "../../../../shared/calendarDate";
import { useCalendarPeriodEvents } from "../../hooks/useCalendarPeriodEvents";
import { TimeGridAllDayRow } from "./TimeGridAllDayRow";
import { TimeGridHeader } from "./TimeGridHeader";

interface TimeGridHeaderPageProps {
  periodKey: string;
  view: TimeGridView;
  weekStart: WeekStart;
  events: readonly CalendarEvent[];
  now: Date;
  selectedDate: Date | null;
  selection: CalendarSelection | null;
  selectedEventId: string | null;
  onSelectDate: (date: Date) => void;
  onSelectEvent: (event: CalendarEvent, date: Date, edit?: boolean) => void;
  onShowMore: (date: Date) => void;
}

function TimeGridHeaderPageContent({
  periodKey,
  view,
  weekStart,
  events: sourceEvents,
  now,
  selectedDate,
  selection,
  selectedEventId,
  onSelectDate,
  onSelectEvent,
  onShowMore,
}: TimeGridHeaderPageProps) {
  const { days, eventIndex } = useCalendarPeriodEvents(periodKey, view, weekStart, sourceEvents);

  return (
    <>
      <TimeGridHeader
        days={days}
        now={now}
        selectedDate={selectedDate}
        onSelectDate={onSelectDate}
      />
      <TimeGridAllDayRow
        days={days}
        now={now}
        eventsByDate={eventIndex.byDate}
        selection={selection}
        selectedEventId={selectedEventId}
        onSelectEvent={onSelectEvent}
        onShowMore={onShowMore}
      />
    </>
  );
}

export const TimeGridHeaderPage = memo(TimeGridHeaderPageContent);
