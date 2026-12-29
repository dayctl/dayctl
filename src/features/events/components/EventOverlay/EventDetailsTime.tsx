import { CalendarDays, Clock } from "lucide-react";
import { PropertyRow } from "../../../../design-system/components";

import { calendarDateToLocalDate, getDateKey, isSameDay } from "../../../../shared/calendarDate";
import { useTimeFormat } from "../../../../app/preferences/useTimeFormat";
import { useDateFormat } from "../../../../app/preferences/useDateFormat";
import { formatLocalDate } from "../../../../shared/dateFormat";
import { formatClockTime } from "../../../../shared/formatters";
import type { CalendarEvent } from "../../event.types";
import { addCalendarDays } from "../../utils/eventDate";
import { getEventStart } from "../../utils/eventRange";

export function EventDetailsTime({ event }: { event: CalendarEvent }) {
  const timeFormat = useTimeFormat();
  const dateFormat = useDateFormat();
  const start = getEventStart(event);
  const end = event.allDay
    ? calendarDateToLocalDate(addCalendarDays(event.endsAt, -1))
    : new Date(event.endsAt);
  const sameDay = isSameDay(start, end);

  return (
    <PropertyRow
      icon={event.allDay ? CalendarDays : Clock}
      label={event.allDay ? "All day" : "Time"}
    >
      {!event.allDay && (
        <span className="w-full font-medium tabular-nums">
          <time dateTime={event.startsAt}>{formatClockTime(start, timeFormat)}</time>
          {" → "}
          <time dateTime={event.endsAt}>{formatClockTime(end, timeFormat)}</time>
        </span>
      )}
      <span className="text-secondary">
        {event.allDay && "All day, "}
        <time dateTime={getDateKey(start)}>{formatLocalDate(start, dateFormat)}</time>
        {!sameDay && (
          <>
            {" – "}
            <time dateTime={getDateKey(end)}>{formatLocalDate(end, dateFormat)}</time>
          </>
        )}
      </span>
    </PropertyRow>
  );
}
