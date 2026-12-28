import type { CalendarGesture } from "./calendarGestureSession";
import type { CalendarDragPhase } from "./calendarGesture.types";
import { getGestureVelocity } from "./calendarGestureSession";
import type { createCalendarPagerController } from "./calendarPagerController";
import type { createClickSuppressor } from "../../../shared/interactions/clickSuppressor";

interface ReleaseHandlers {
  onSwipe: (direction: -1 | 1, count?: number) => void;
  snap?: boolean;
  onTap: (target: HTMLElement, clientY: number) => void;
  onLongPress: (target: HTMLElement, clientY: number, clientX: number) => void;
}

interface FinishContext {
  handlers: ReleaseHandlers;
  canNavigate: () => boolean;
  pager: ReturnType<typeof createCalendarPagerController>;
  clicks: ReturnType<typeof createClickSuppressor>;
  stopEdge: () => void;
  emit: (gesture: CalendarGesture, phase: CalendarDragPhase) => void;
  suppress: (gesture: CalendarGesture) => void;
}

export function suppressClicks(
  clicks: ReturnType<typeof createClickSuppressor>,
  gesture: CalendarGesture,
) {
  if (gesture.pointerType === "pan") clicks.suppressAuxClick();
  else clicks.suppress();
}

export function settleGesture(
  gesture: CalendarGesture,
  time: number,
  handlers: ReleaseHandlers,
  pager: ReturnType<typeof createCalendarPagerController>,
  clicks: ReturnType<typeof createClickSuppressor>,
) {
  const { target, position, phase, origin, pointerType } = gesture;

  if (phase === "swiping") {
    suppressClicks(clicks, gesture);
    pager.release(
      position.x - origin.x,
      getGestureVelocity(gesture, time),
      handlers.onSwipe,
      handlers.snap ?? false,
    );
    return;
  }

  if (!target || pointerType === "mouse") {
    return;
  }

  if (phase === "armed") {
    clicks.suppress();
    handlers.onLongPress(target, position.y, position.x);
  } else if (target.dataset.gesture !== "event" && target.dataset.gesture !== "resize") {
    handlers.onTap(target, position.y);
  }
}

export function finishGesture(
  current: CalendarGesture,
  time: number,
  { handlers, canNavigate, pager, clicks, stopEdge, emit, suppress }: FinishContext,
) {
  if (current.phase === "manipulating") {
    emit(current, "move");
    stopEdge();
    suppress(current);
    pager.finish();
    emit(current, "end");
    return;
  }

  if (current.phase === "swiping" && !canNavigate()) {
    suppress(current);
    pager.cancelDrag();
    return;
  }

  if (current.phase === "swiping") {
    pager.drag(current.position.x - current.origin.x, handlers.onSwipe);
  }

  if (current.pointerType === "pan" && current.phase !== "swiping") {
    clicks.suppressAuxClick();
    return;
  }

  settleGesture(current, time, handlers, pager, clicks);
}
