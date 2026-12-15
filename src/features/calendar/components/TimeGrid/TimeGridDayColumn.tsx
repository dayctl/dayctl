import type { MouseEvent } from "react";

import { getDateKey, isSameDay, isWeekend } from "../../../../shared/calendarDate";
import { useTimeFormat } from "../../../../app/preferences/useTimeFormat";
import { useDateFormat } from "../../../../app/preferences/useDateFormat";
import { formatClockMinute, formatFullCalendarDate } from "../../../../shared/formatters";
import type { CalendarEvent } from "../../../events/event.types";
import { getSelectionSegment } from "../../utils/calendarSelection";
import type { CalendarSelection, TimedCalendarSelection } from "../../utils/calendarSelection";
import {
  getGridIntervalStyle,
  getGridPosition,
  getSlotMinute,
  isGridMinuteVisible,
} from "../../utils/timeGridGeometry";
import type { TimeGridRange } from "../../utils/timeGridGeometry";
import type { PositionedEvent } from "../../utils/timeGridLayout";
import type { TimeGridInteraction } from "./timeGrid.types";
import { TimeGridCursor } from "./TimeGridCursor";
import { TimeGridDraft } from "./TimeGridDraft";
import { TimeGridDragPreview } from "./TimeGridDragPreview";
import { TimeGridEventStack } from "./TimeGridEventStack";

interface TimeGridDayColumnProps extends TimeGridInteraction {
  date: Date;
  now: Date;
  selected: boolean;
  items: PositionedEvent[];
  range: TimeGridRange;
  slot: TimedCalendarSelection | null;
  selection: CalendarSelection | null;
  cursorMinute: number | null;
  selectedEventId: string | null;
  onCreateEvent: (date: Date, startMinute: number) => void;
  onSelectEvent: (event: CalendarEvent, date: Date, edit?: boolean) => void;
}

export function TimeGridDayColumn({
  date,
  now,
  selected,
  items,
  range,
  slot,
  selection,
  cursorMinute,
  selectedEventId,
  onCreateEvent,
  onSelectEvent,
  dragPreview,
  draggingEventId,
  resizeEventId,
}: TimeGridDayColumnProps) {
  const timeFormat = useTimeFormat();
  const dateFormat = useDateFormat();
  const dateKey = getDateKey(date);
  const slotSegment = slot ? getSelectionSegment(slot, dateKey) : null;

  const slotStyle = slotSegment
    ? getGridIntervalStyle(slotSegment.minute, slotSegment.endMinute, range)
    : null;

  const nowMinute = now.getHours() * 60 + now.getMinutes();
  const hourCount = (range.endMinute - range.startMinute) / 60;

  function handleDoubleClick(event: MouseEvent<HTMLDivElement>) {
    onCreateEvent(date, getSlotMinute(event.currentTarget, event.clientY));
  }

  return (
    <div
      className="time-grid__day data-[weekend=true]:bg-surface-muted"
      data-weekend={isWeekend(date)}
      data-selected={selected}
      data-gesture="slot"
      data-date={dateKey}
      data-grid-start={range.startMinute}
      data-grid-end={range.endMinute}
      onDoubleClick={handleDoubleClick}
    >
      {Array.from({ length: hourCount }, (_, hour) => (
        <div key={hour} className="time-grid__slot" aria-hidden="true" />
      ))}

      {slotSegment && slotStyle && (
        <button
          type="button"
          className="absolute inset-x-0.5 z-[2] cursor-pointer overflow-hidden rounded-sm border border-transparent bg-accent px-1 text-left text-xs font-semibold text-accent-foreground focus-visible:brightness-90"
          style={slotStyle}
          aria-label={`New event on ${formatFullCalendarDate(date, dateFormat)} at ${formatClockMinute(slotSegment.minute, timeFormat)}`}
          onClick={() => onCreateEvent(date, slotSegment.minute)}
        >
          + {formatClockMinute(slotSegment.minute, timeFormat)}
        </button>
      )}

      <TimeGridEventStack
        items={items}
        date={date}
        range={range}
        selectedEventId={selectedEventId}
        draggingEventId={draggingEventId}
        resizeEventId={resizeEventId}
        onSelect={onSelectEvent}
      />

      <TimeGridDraft date={dateKey} selection={selection} range={range} />

      {selected && cursorMinute !== null && (
        <TimeGridCursor minute={cursorMinute} range={range} visible={!selection} />
      )}

      {dragPreview && <TimeGridDragPreview event={dragPreview} date={date} range={range} />}

      {isSameDay(date, now) && isGridMinuteVisible(nowMinute, range) && (
        <div
          className="time-grid__now pointer-events-none absolute left-0 right-0 z-[3] h-px bg-time-grid-now"
          aria-hidden="true"
          style={{ top: getGridPosition(nowMinute, range) }}
        />
      )}
    </div>
  );
}
