import { memo } from "react";
import type { MonthWeekEvent } from "../../utils/monthWeekLayout";
import { getDateKey } from "../../../../shared/calendarDate";
import { isEventPast } from "../../../events/utils/eventRange";
import { MonthViewEvent } from "./MonthViewEvent";

interface MonthViewWeekEventsProps {
  days: readonly Date[];
  now: Date;
  events: readonly MonthWeekEvent[];
  selectedEventId: string | null;
  onSelectEvent: (event: MonthWeekEvent["event"], date: Date, edit?: boolean) => void;
  className?: string;
}

function MonthViewWeekEventsContent({
  days,
  now,
  events,
  selectedEventId,
  onSelectEvent,
  className = "month-view__event-layer",
}: MonthViewWeekEventsProps) {
  return (
    <div className={className} aria-label="Events this week">
      {events.map(({ event, startColumn, endColumn, lane }) => (
        <MonthViewEvent
          key={event.id}
          event={event}
          date={days[startColumn]}
          rangeStart={getDateKey(days[startColumn])}
          rangeEnd={getDateKey(days[endColumn - 1])}
          startColumn={startColumn}
          endColumn={endColumn}
          lane={lane}
          past={isEventPast(event, now)}
          selected={event.id === selectedEventId}
          onSelect={onSelectEvent}
        />
      ))}
    </div>
  );
}

export const MonthViewWeekEvents = memo(MonthViewWeekEventsContent);
