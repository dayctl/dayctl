import { addDays, getDateKey } from "../../../../shared/calendarDate";
import { useTimeFormat } from "../../../../app/preferences/useTimeFormat";
import { formatClockTime } from "../../../../shared/formatters";
import type { CalendarEvent } from "../../../events/event.types";
import { clipGridInterval, getGridIntervalStyle } from "../../utils/timeGridGeometry";
import type { TimeGridRange } from "../../utils/timeGridGeometry";
import type { PositionedEvent } from "../../utils/timeGridLayout";
import { useCalendarColorStyle } from "../../../calendars/calendarColorContext";
import { EventRepeatIcon } from "../../../events/components/EventRepeatIcon/EventRepeatIcon";
import { EventHint } from "../EventHint/EventHint";

interface TimeGridEventProps {
  item: PositionedEvent;
  date: Date;
  range: TimeGridRange;
  selected: boolean;
  dragging: boolean;
  onSelect: (event: CalendarEvent, date: Date, edit?: boolean) => void;
}

export function TimeGridEvent({
  item,
  date,
  range,
  selected,
  dragging,
  onSelect,
}: TimeGridEventProps) {
  const timeFormat = useTimeFormat();
  const { event, startMinute, endMinute, column, columnCount } = item;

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

  const width = 100 / columnCount;

  return (
    <button
      type="button"
      className="time-grid__event ds-event pointer-events-auto absolute flex min-w-0 cursor-pointer flex-col gap-0.5 overflow-hidden border border-transparent bg-clip-padding px-1.5 py-1 text-left text-xs leading-tight"
      data-event-id={event.id}
      data-gesture="event"
      data-date={getDateKey(date)}
      data-selected={selected}
      data-draggable={event.occurrence ? undefined : "true"}
      data-dragging={dragging || undefined}
      data-clipped-start={interval.clippedStart || undefined}
      data-clipped-end={interval.clippedEnd || undefined}
      aria-pressed={selected}
      aria-label={`${event.title}, ${startLabel} to ${endLabel}${event.occurrence ? ", repeats" : ""}`}
      title={event.title}
      style={{
        ...style,
        ...calendarColorStyle,
        left: `${column * width}%`,
        width: `${width}%`,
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
        className={`time-grid__event-title shrink-0 overflow-hidden text-ellipsis whitespace-nowrap font-semibold${event.occurrence ? " pr-4" : ""}`}
      >
        {event.title}
      </span>
      {event.occurrence && (
        <EventRepeatIcon className="time-grid__event-repeat absolute right-1 top-1" />
      )}

      <span className="time-grid__event-time overflow-hidden text-ellipsis whitespace-nowrap tabular-nums text-secondary">
        {startLabel} – {endLabel}
      </span>

      <EventHint eventId={event.id} date={getDateKey(date)} />
    </button>
  );
}
