import type { CalendarEvent } from "../../../events/event.types";
import { isEventPast } from "../../../events/utils/eventRange";
import { useEventStackHover } from "../../hooks/useEventStackHover";
import { useEventPreview } from "../../context/eventPreviewContext";
import type { TimeGridRange } from "../../utils/timeGridGeometry";
import type { PositionedEvent } from "../../utils/timeGridLayout";
import { TimeGridEventLayer } from "./TimeGridEventLayer";

interface TimeGridEventStackProps {
  items: PositionedEvent[];
  date: Date;
  now: Date;
  range: TimeGridRange;
  selectedEventId: string | null;
  draggingEventId: string | null;
  resizeEventId: string | null;
  onSelect: (event: CalendarEvent, date: Date, edit?: boolean) => void;
}

export function TimeGridEventStack({
  items,
  date,
  now,
  range,
  selectedEventId,
  draggingEventId,
  resizeEventId,
  onSelect,
}: TimeGridEventStackProps) {
  const preview = useEventPreview();

  function requestPreview(
    eventId: string | null,
    root: HTMLElement,
    source: "pointer" | "focus" = "pointer",
  ) {
    if (!preview) return;

    if (draggingEventId || resizeEventId) {
      preview.dismiss();
      return;
    }

    if (!eventId) {
      preview.leave();
      return;
    }

    const item = items.find((candidate) => candidate.event.id === eventId);

    const anchor = Array.from(
      root.querySelectorAll<HTMLElement>('button[data-gesture="event"]'),
    ).find((element) => element.dataset.eventId === eventId);

    if (!item || !anchor) {
      preview.dismiss();
      return;
    }

    preview.request({ event: item.event, anchor }, source);
  }

  const { hoveredEventId, handlers } = useEventStackHover(
    items,
    range,
    JSON.stringify([selectedEventId, draggingEventId, resizeEventId]),
    requestPreview,
  );

  return (
    <div
      className="time-grid__events"
      {...handlers}
      onPointerLeave={() => {
        handlers.onPointerLeave();
        preview?.leave();
      }}
      onFocus={(focus) => {
        handlers.onFocus(focus);

        const target = focus.target;

        if (target.matches('button[data-gesture="event"]:focus-visible')) {
          requestPreview(target.dataset.eventId ?? null, focus.currentTarget, "focus");
        }
      }}
      onBlur={() => {
        preview?.dismiss();
      }}
      onPointerDown={() => {
        preview?.dismiss();
      }}
    >
      {items.map((item) => (
        <TimeGridEventLayer
          key={item.event.id}
          item={item}
          date={date}
          range={range}
          past={isEventPast(item.event, now)}
          selected={item.event.id === selectedEventId}
          hovered={item.event.id === hoveredEventId}
          dragging={item.event.id === draggingEventId}
          resizing={item.event.id === resizeEventId}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}
