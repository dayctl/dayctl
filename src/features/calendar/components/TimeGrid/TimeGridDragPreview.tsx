import type { CSSProperties } from "react";

import { addDays } from "../../../../shared/calendarDate";
import { useTimeFormat } from "../../../../app/preferences/useTimeFormat";
import { formatClockTime, formatDuration, formatEventTitle } from "../../../../shared/formatters";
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

  const first = new Date(event.startsAt) >= date;
  const last = new Date(event.endsAt) <= addDays(date, 1);
  const minutes = (Date.parse(event.endsAt) - Date.parse(event.startsAt)) / 60_000;

  return (
    <div
      className="time-grid__drag-preview ds-event"
      aria-hidden="true"
      data-first={first}
      data-last={last}
      style={
        {
          ...style,
          ...calendarColorStyle,
          "--preview-top": style.top,
          "--preview-height": style.height,
        } as CSSProperties
      }
    >
      <span className="time-grid__event-title truncate font-semibold">
        {formatEventTitle(event.title)}
      </span>

      <span className="truncate tabular-nums">{getLabel(event, date, timeFormat)}</span>
      <span className="time-grid__drag-duration truncate tabular-nums">
        {formatDuration(minutes)}
      </span>
    </div>
  );
}
