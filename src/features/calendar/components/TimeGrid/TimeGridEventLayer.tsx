import { memo } from "react";
import type { CSSProperties } from "react";

import type { CalendarEvent } from "../../../events/event.types";
import type { TimeGridRange } from "../../utils/timeGridGeometry";
import type { PositionedEvent } from "../../utils/timeGridLayout";
import { TimeGridEvent } from "./TimeGridEvent";
import { TimeGridResizeHandles } from "./TimeGridResizeHandles";

interface TimeGridEventLayerProps {
  item: PositionedEvent;
  date: Date;
  range: TimeGridRange;
  past: boolean;
  selected: boolean;
  hovered: boolean;
  dragging: boolean;
  resizing: boolean;
  onSelect: (event: CalendarEvent, date: Date, edit?: boolean) => void;
}

export const TimeGridEventLayer = memo(function TimeGridEventLayer({
  item,
  date,
  range,
  past,
  selected,
  hovered,
  dragging,
  resizing,
  onSelect,
}: TimeGridEventLayerProps) {
  return (
    <div
      className="time-grid__event-layer"
      data-raised={selected || resizing || undefined}
      data-hovered={hovered || undefined}
      style={{ "--time-grid-stack": item.column } as CSSProperties}
    >
      <TimeGridEvent
        item={item}
        date={date}
        range={range}
        past={past}
        selected={selected}
        dragging={dragging}
        onSelect={onSelect}
      />

      <TimeGridResizeHandles item={item} date={date} range={range} active={resizing} />
    </div>
  );
});
