import { addDays } from "../../../../shared/calendarDate";
import { useTimeFormat } from "../../../../app/preferences/useTimeFormat";
import { formatClockTime, formatEventTitle } from "../../../../shared/formatters";
import type { TimeFormat } from "../../../../shared/formatters";
import type { CalendarEvent } from "../../../events/event.types";
import { layoutDayEvents } from "../../utils/timeGridLayout";
import { getGridIntervalStyle } from "../../utils/timeGridGeometry";
import type { TimeGridRange } from "../../utils/timeGridGeometry";
import { useCalendarColorStyle } from "../../../calendars/calendarColorContext";

interface TimeGridDragPreviewProps {
  event: CalendarEvent;
  date: Date;
  range: TimeGridRange;
}

function getLabel(event: CalendarEvent, date: Date, format: TimeFormat): string {
  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);
  const first = start >= date;
  const last = end <= addDays(date, 1);

  if (first && last) {
    return `${formatClockTime(start, format)} – ${formatClockTime(end, format)}`;
  }

  if (first) {
    return `${formatClockTime(start, format)} –`;
  }

  return last ? `– ${formatClockTime(end, format)}` : "";
}

export function TimeGridDragPreview({ event, date, range }: TimeGridDragPreviewProps) {
  const timeFormat = useTimeFormat();
  const calendarColorStyle = useCalendarColorStyle(event.calendarId);
  const item = layoutDayEvents(date, [event])[0];

  if (!item) {
    return null;
  }

  const style = getGridIntervalStyle(item.startMinute, item.endMinute, range);

  if (!style) {
    return null;
  }

  return (
    <div
      className="time-grid__drag-preview ds-event"
      aria-hidden="true"
      style={{ ...style, ...calendarColorStyle }}
    >
      <span className="time-grid__event-title truncate font-semibold">
        {formatEventTitle(event.title)}
      </span>

      <span className="truncate tabular-nums">{getLabel(event, date, timeFormat)}</span>
    </div>
  );
}
