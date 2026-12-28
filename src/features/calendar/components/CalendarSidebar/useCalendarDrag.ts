import { useLayoutEffect } from "react";
import type { RefObject } from "react";

import type { PointerPosition } from "../../../../shared/interactions/dragOverlay";
import { exceedsDragThreshold } from "../../../../shared/interactions/dragThreshold";
import { attachPointerListeners } from "../../../../shared/interactions/pointerListeners";
import { useStableCallback } from "../../../../shared/useStableCallback";
import { startCalendarDrag } from "./calendarDragSession";
import type { CalendarDrop, CalendarDragSession } from "./calendarDragSession";

interface PendingDrag {
  pointerId: number;
  id: string;
  source: HTMLElement;
  origin: PointerPosition;
  session: CalendarDragSession | null;
}

export function useCalendarDrag(
  containerRef: RefObject<HTMLElement | null>,
  accepts: (id: string, list: string) => boolean,
  onDrop: (id: string, drop: CalendarDrop) => void,
) {
  const acceptsList = useStableCallback(accepts);
  const dropCalendar = useStableCallback(onDrop);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let drag: PendingDrag | null = null;
    let settling: CalendarDragSession | null = null;

    function release(action: "drop" | "cancel") {
      settling = drag?.session ?? null;
      drag = null;
      settling?.[action](() => {
        settling = null;
      });
    }

    const detach = attachPointerListeners(container, {
      down(event) {
        const target = event.target as Element;
        const source = target.closest?.<HTMLElement>("[data-calendar-id]");
        const id = source?.dataset.calendarId;
        if (drag || settling || event.button !== 0 || event.pointerType === "touch") return;
        if (!source || !id || !container.contains(source) || target.closest("button")) return;
        event.preventDefault();
        drag = {
          pointerId: event.pointerId,
          id,
          source,
          origin: { x: event.clientX, y: event.clientY },
          session: null,
        };
      },
      move(event) {
        if (!drag || event.pointerId !== drag.pointerId) return;
        const { id, source, origin } = drag;
        const position = { x: event.clientX, y: event.clientY };
        const [dx, dy] = [position.x - origin.x, position.y - origin.y];
        if (!drag.session) {
          if (!exceedsDragThreshold(dx, dy, event.pointerType)) return;
          drag.session = startCalendarDrag({
            container,
            source,
            origin,
            accepts: (list) => acceptsList(id, list),
            commit: (drop) => dropCalendar(id, drop),
          });
        }
        drag.session.move(position);
      },
      up(event) {
        if (event.pointerId === drag?.pointerId) release("drop");
      },
      cancel(event) {
        if (event.pointerId === drag?.pointerId) release("cancel");
      },
      interrupt: () => release("cancel"),
      escape: () => release("cancel"),
      ownsEscape: () => Boolean(drag?.session),
      ownsScroll: () => Boolean(drag?.session),
      ownsContextMenu: () => Boolean(drag?.session),
    });

    return () => {
      detach();
      drag?.session?.dispose();
      settling?.dispose();
    };
  }, [containerRef, acceptsList, dropCalendar]);
}
