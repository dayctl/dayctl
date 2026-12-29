import { useLayoutEffect } from "react";
import type { RefObject } from "react";

import { useStableCallback } from "../useStableCallback";
import { createClickSuppressor } from "./clickSuppressor";
import type { PointerPosition } from "./dragOverlay";
import { exceedsDragThreshold } from "./dragThreshold";
import { attachPointerListeners } from "./pointerListeners";

interface PointerDragSession {
  move: (position: PointerPosition) => void;
  drop: () => void;
  cancel: () => void;
}

interface PendingDrag {
  pointerId: number;
  source: HTMLElement;
  origin: PointerPosition;
  session: PointerDragSession | null;
}

export function usePointerDrag(
  containerRef: RefObject<HTMLElement | null>,
  selector: string,
  onStart: (source: HTMLElement, origin: PointerPosition) => PointerDragSession | null,
) {
  const start = useStableCallback(onStart);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const clicks = createClickSuppressor(container);
    let drag: PendingDrag | null = null;

    function release(action: "drop" | "cancel") {
      const session = drag?.session;
      drag = null;
      if (!session) return;
      clicks.suppress();
      session[action]();
    }

    const detach = attachPointerListeners(container, {
      down(event) {
        if (drag || event.button !== 0 || !event.isPrimary || event.pointerType === "touch") return;
        const target = event.target as Element;
        const source = target.closest?.<HTMLElement>(selector);
        if (!source || !container.contains(source) || target.closest("input, textarea")) return;
        drag = {
          pointerId: event.pointerId,
          source,
          origin: { x: event.clientX, y: event.clientY },
          session: null,
        };
      },
      move(event) {
        if (!drag || event.pointerId !== drag.pointerId) return;
        const position = { x: event.clientX, y: event.clientY };
        if (!drag.session) {
          const { source, origin } = drag;
          const distance = [position.x - origin.x, position.y - origin.y] as const;
          if (!exceedsDragThreshold(...distance, event.pointerType)) return;

          drag.session = start(source, origin);
          if (!drag.session) {
            drag = null;
            return;
          }
          container.setPointerCapture?.(event.pointerId);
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
      release("cancel");
      clicks.clear();
    };
  }, [containerRef, selector, start]);
}
