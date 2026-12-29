import { addDays, getDateKey } from "../../../../shared/calendarDate";
import { useTimeFormat } from "../../../../app/preferences/useTimeFormat";
import { formatClockTime, formatEventTitle } from "../../../../shared/formatters";
import type { CalendarEvent } from "../../../events/event.types";
import {
  clipGridInterval,
  getEventHorizontalStyle,
  getGridIntervalStyle,
} from "../../utils/timeGridGeometry";
import type { TimeGridRange } from "../../utils/timeGridGeometry";
import type { PositionedEvent } from "../../utils/timeGridLayout";
import { useCalendarColorStyle } from "../../../calendars/calendarColorContext";
import { syncStateSuffix } from "../../../events/utils/syncState";
import { EventRepeatIcon } from "../../../events/components/EventRepeatIcon/EventRepeatIcon";
import { describeTaskItem, EventTaskMark } from "../EventTaskMark/EventTaskMark";
import { EventHint } from "../EventHint/EventHint";

interface TimeGridEventProps {
  item: PositionedEvent;
  date: Date;
  range: TimeGridRange;
  past: boolean;
  selected: boolean;
  dragging: boolean;
  onSelect: (event: CalendarEvent, date: Date, edit?: boolean) => void;
}

export function TimeGridEvent({
  item,
  date,
  range,
  past,
  selected,
  dragging,
  onSelect,
}: TimeGridEventProps) {
  const timeFormat = useTimeFormat();
  const { event, startMinute, endMinute, columnCount } = item;

  const calendarColorStyle = useCalendarColorStyle(event.calendarId);

  const interval = clipGridInterval(startMinute, endMinute, range);
  const style = getGridIntervalStyle(startMinute, endMinute, range);

  if (!interval || !style) {
    return null;
  }

  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);

  const startLabel = start < date ? "Continues" : formatClockTime(start, timeFormat);
  const endLabel = end > addDays(date, 1) ? "Continues" : formatClockTime(end, timeFormat);

  return (
    <button
      type="button"
      className="time-grid__event ds-event pointer-events-auto absolute flex min-w-0 cursor-pointer flex-col overflow-hidden px-1.5 py-0 text-left text-xs leading-tight"
      data-event-id={event.id}
      data-gesture="event"
      data-date={getDateKey(date)}
      data-selected={selected}
      data-past={past || undefined}
      data-sync-state={event.syncState}
      data-task={event.task ? (event.allDay ? "due" : "block") : undefined}
      data-task-completed={event.task?.completed || undefined}
      data-overlapping={columnCount > 1 || undefined}
      data-draggable={!event.readOnly}
      data-dragging={dragging || undefined}
      data-clipped-start={interval.clippedStart || undefined}
      data-clipped-end={interval.clippedEnd || undefined}
      title={endMinute - startMinute <= 15 ? formatEventTitle(event.title) : undefined}
      aria-pressed={selected}
      aria-label={`${formatEventTitle(event.title)}, ${startLabel} to ${endLabel}${describeTaskItem(event)}${event.occurrence ? ", repeats" : ""}${syncStateSuffix(event)}`}
      style={{
        ...style,
        ...calendarColorStyle,
        ...getEventHorizontalStyle(item),
      }}
      onClick={(click) => {
        click.stopPropagation();
        onSelect(event, date);
      }}
      onDoubleClick={(click) => {
        click.stopPropagation();
        onSelect(event, date, true);
      }}
    >
      <span
        className={`time-grid__event-title shrink-0 overflow-hidden text-ellipsis whitespace-nowrap font-medium${event.occurrence ? " pr-4" : ""}`}
      >
        <EventTaskMark event={event} />
        {formatEventTitle(event.title)}
      </span>
      {event.occurrence && (
        <EventRepeatIcon className="time-grid__event-repeat absolute right-1 top-1" />
      )}

      <span className="time-grid__event-time overflow-hidden text-ellipsis whitespace-nowrap tabular-nums">
        {startLabel} – {endLabel}
      </span>

      <EventHint eventId={event.id} date={getDateKey(date)} />
    </button>
  );
}
