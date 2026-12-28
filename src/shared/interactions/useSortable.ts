import { useLayoutEffect } from "react";
import type { RefObject } from "react";

import { useStableCallback } from "../useStableCallback";
import { createClickSuppressor } from "./clickSuppressor";
import { exceedsDragThreshold } from "./dragThreshold";
import { attachPointerListeners } from "./pointerListeners";
import { startSortableSession } from "./sortableSession";
import type { SortableSession } from "./sortableSession";

interface PendingDrag {
  pointerId: number;
  pointerType: string;
  source: HTMLElement;
  handle: HTMLElement;
  origin: { x: number; y: number };
  session: SortableSession | null;
}

export function useSortable(
  containerRef: RefObject<HTMLElement | null>,
  onMove: (id: string, index: number) => void,
) {
  const move = useStableCallback(onMove);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const clicks = createClickSuppressor(container);
    let drag: PendingDrag | null = null;
    let settling: SortableSession | null = null;

    function release(action: "drop" | "cancel") {
      const current = drag;
      drag = null;
      if (!current?.session) return;
      clicks.suppress();
      settling = current.session;
      current.session[action]();
    }

    const commit = (id: string, index: number) => {
      const focused = document.activeElement;
      move(id, index);
      if (focused instanceof HTMLElement && focused.isConnected) {
        focused.focus({ preventScroll: true });
      }
    };

    const detach = attachPointerListeners(container, {
      down(event) {
        if (drag || settling || event.button !== 0 || !event.isPrimary) return;
        const handle = (event.target as Element).closest?.<HTMLElement>("[data-sortable-handle]");
        const source = handle?.closest<HTMLElement>("[data-sortable-id]");
        if (!handle || !source || source.parentElement !== container) return;
        drag = {
          pointerId: event.pointerId,
          pointerType: event.pointerType,
          source,
          handle,
          origin: { x: event.clientX, y: event.clientY },
          session: null,
        };
      },
      move(event) {
        if (!drag || event.pointerId !== drag.pointerId) return;
        const position = { x: event.clientX, y: event.clientY };
        if (drag.session) {
          drag.session.move(position);
          return;
        }
        const { origin } = drag;
        if (!exceedsDragThreshold(position.x - origin.x, position.y - origin.y, drag.pointerType)) {
          return;
        }
        drag.handle.setPointerCapture?.(drag.pointerId);
        drag.session = startSortableSession({
          container,
          source: drag.source,
          origin,
          position,
          commit,
          end: () => {
            settling = null;
          },
        });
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
      drag = null;
      clicks.clear();
    };
  }, [containerRef, move]);
}
