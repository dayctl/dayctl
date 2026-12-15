import { addDays, getDateKey } from "../../../../shared/calendarDate";
import {
  clipGridInterval,
  getEventHorizontalStyle,
  getGridPosition,
} from "../../utils/timeGridGeometry";
import type { TimeGridRange } from "../../utils/timeGridGeometry";
import type { PositionedEvent } from "../../utils/timeGridLayout";

interface TimeGridResizeHandlesProps {
  item: PositionedEvent;
  date: Date;
  active: boolean;
  range: TimeGridRange;
}

export function TimeGridResizeHandles({ item, date, active, range }: TimeGridResizeHandlesProps) {
  const { event, startMinute, endMinute } = item;

  const interval = clipGridInterval(startMinute, endMinute, range);

  if (!interval || event.readOnly) {
    return null;
  }

  const edges = [
    {
      edge: "start",
      minute: startMinute,
      shown: new Date(event.startsAt) >= date && !interval.clippedStart,
    },
    {
      edge: "end",
      minute: endMinute,
      shown: new Date(event.endsAt) <= addDays(date, 1) && !interval.clippedEnd,
    },
  ] as const;

  return edges
    .filter(({ shown }) => shown)
    .map(({ edge, minute }) => (
      <div
        key={edge}
        className="time-grid__resize"
        aria-hidden="true"
        data-gesture="resize"
        data-edge={edge}
        data-event-id={event.id}
        data-date={getDateKey(date)}
        data-active={active || undefined}
        style={{
          top: getGridPosition(minute, range),
          ...getEventHorizontalStyle(item),
        }}
      />
    ));
}
