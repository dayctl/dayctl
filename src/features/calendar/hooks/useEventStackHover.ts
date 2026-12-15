import { useState } from "react";
import type { FocusEvent, PointerEvent } from "react";

import { findStackOwner, getGridMinute } from "../utils/timeGridGeometry";
import type { TimeGridRange } from "../utils/timeGridGeometry";
import type { PositionedEvent } from "../utils/timeGridLayout";

function getPointedEventId(
  pointer: PointerEvent<HTMLElement>,
  items: readonly PositionedEvent[],
  range: TimeGridRange,
): string | null {
  const target = pointer.target instanceof Element ? pointer.target : null;
  const handle = target?.closest<HTMLElement>('[data-gesture="resize"]');

  if (handle) {
    return handle.dataset.eventId ?? null;
  }

  const bounds = pointer.currentTarget.getBoundingClientRect();
  const owner = findStackOwner(
    items,
    ((pointer.clientX - bounds.left) / bounds.width) * 100,
    getGridMinute(bounds, pointer.clientY, range),
  );

  return (
    owner?.event.id ?? target?.closest<HTMLElement>("[data-event-id]")?.dataset.eventId ?? null
  );
}

export function useEventStackHover(
  items: readonly PositionedEvent[],
  range: TimeGridRange,
  resetKey: string,
  onPointedEvent?: (eventId: string | null, root: HTMLElement) => void,
) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [trackedKey, setTrackedKey] = useState(resetKey);

  if (trackedKey !== resetKey) {
    setTrackedKey(resetKey);
    setHovered(null);
  }

  return {
    hoveredEventId: hovered,
    handlers: {
      onPointerMove(pointer: PointerEvent<HTMLElement>) {
        if (pointer.pointerType === "mouse" && pointer.buttons === 0) {
          const eventId = getPointedEventId(pointer, items, range);

          setHovered(eventId);

          const target = pointer.target instanceof Element ? pointer.target : null;

          const resizing = target?.closest('[data-gesture="resize"]');

          onPointedEvent?.(resizing ? null : eventId, pointer.currentTarget);
        }
      },

      onPointerLeave: () => setHovered(null),

      onFocus(focus: FocusEvent<HTMLElement>) {
        if (focus.target.matches(":focus-visible")) {
          setHovered(null);
        }
      },
    },
  };
}
