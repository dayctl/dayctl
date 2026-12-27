import { isApplePlatform } from "../../../shared/platform";
import type { CalendarGestureHandlers, CalendarDragPhase } from "./calendarGesture.types";
import { CALENDAR_GESTURE, DRAG_THRESHOLD_SCALE, LONG_PRESS_MS } from "./calendarGestureConfig";
import { decideGesture } from "./calendarGestureMachine";
import { getGestureTarget, getManipulation, isReservedStart } from "./calendarGestureTarget";
import type { createClickSuppressor } from "../../../shared/interactions/clickSuppressor";
import type { createEdgePager } from "./calendarEdgePaging";
import type { createCalendarPagerController } from "./calendarPagerController";
import type { attachCalendarWheelPaging } from "./calendarWheelPaging";
import { createGesture, trackGesture } from "./calendarGestureSession";
import type { CalendarGesture } from "./calendarGestureSession";

interface PointerHandlerOptions {
  root: HTMLElement;
  handlers: { current: CalendarGestureHandlers };
  pointers: Set<number>;
  pager: ReturnType<typeof createCalendarPagerController>;
  clicks: ReturnType<typeof createClickSuppressor>;
  edge: ReturnType<typeof createEdgePager>;
  wheel: Pick<ReturnType<typeof attachCalendarWheelPaging>, "cancel">;
  canNavigate: () => boolean;
  getGesture: () => CalendarGesture | null;
  setGesture: (gesture: CalendarGesture | null) => void;
  release: () => CalendarGesture | null;
  cancel: () => void;
  emit: (gesture: CalendarGesture, phase: CalendarDragPhase) => void;
}

export function createCalendarGesturePointerHandlers(options: PointerHandlerOptions) {
  const {
    root,
    handlers,
    pointers,
    pager,
    clicks,
    edge,
    wheel,
    canNavigate,
    getGesture,
    setGesture,
    release,
    cancel,
    emit,
  } = options;

  function down(event: PointerEvent) {
    const source = event.target instanceof Element ? event.target : null;

    if (!source || !root.contains(source)) {
      if (event.pointerType !== "mouse") cancel();
      return;
    }

    wheel.cancel();
    clicks.clear();
    pager.finish();

    const touch = event.pointerType !== "mouse";
    const middlePan = !touch && event.button === 1;

    if (event.pointerType === "mouse" && event.button !== 0 && !middlePan) return;
    if (middlePan && !canNavigate()) return;
    if (!touch && event.ctrlKey && isApplePlatform()) return;

    if (event.isPrimary) pointers.clear();
    pointers.add(event.pointerId);

    if (pointers.size > 1 || isReservedStart(source, event)) {
      cancel();
      return;
    }

    const target = middlePan ? null : getGestureTarget(source);
    const position = { x: event.clientX, y: event.clientY };
    const manipulation =
      !middlePan && handlers.current.onDrag ? getManipulation(target, position) : null;

    if (!touch && !middlePan && !manipulation) return;

    const current = createGesture(event, target, manipulation, middlePan ? "pan" : undefined);
    setGesture(current);

    if (middlePan) event.preventDefault();

    if (touch && manipulation?.kind.startsWith("resize") !== true) {
      current.timer = window.setTimeout(() => {
        if (getGesture() === current && current.target) {
          current.phase = "armed";
          current.target.setAttribute("data-armed", "true");
        }
      }, LONG_PRESS_MS);
    } else if (!touch && handlers.current.longPressDrag && manipulation?.kind === "move") {
      current.timer = window.setTimeout(() => {
        if (getGesture() !== current || current.phase !== "pending") return;
        current.phase = "manipulating";
        emit(current, "start");
      }, CALENDAR_GESTURE.holdMs);
    }
  }

  function move(event: PointerEvent) {
    const current = getGesture();
    if (!current || event.pointerId !== current.id) return;

    trackGesture(current, event);
    const dx = current.position.x - current.origin.x;

    if (current.phase === "pending" || current.phase === "armed") {
      const decision = decideGesture({
        pointerType: current.pointerType,
        armed: current.phase === "armed",
        manipulable: current.manipulation !== null,
        immediate: current.manipulation?.kind.startsWith("resize") ?? false,
        requiresHold:
          handlers.current.longPressDrag === true && current.manipulation?.kind === "move",
        dx,
        dy: current.position.y - current.origin.y,
        thresholdScale: DRAG_THRESHOLD_SCALE[handlers.current.dragSensitivity ?? "standard"],
      });

      if (decision === "wait") return;

      window.clearTimeout(current.timer);
      current.target?.removeAttribute("data-armed");

      if (decision === "abandon") {
        release();
        clicks.suppress();
        return;
      }

      if (decision === "swipe" && !canNavigate()) {
        release();
        clicks.suppress();
        return;
      }

      current.phase = decision === "swipe" ? "swiping" : "manipulating";

      if (decision === "manipulate") {
        emit(current, "start");
        edge.update(current.position.x);
        return;
      }

      if (decision === "swipe") handlers.current.onNavigationStart?.();
    }

    if (current.phase === "swiping") {
      pager.drag(dx, (direction, count) => {
        if (!canNavigate()) return false;
        handlers.current.onSwipe(direction, count);
        return true;
      });
    } else {
      edge.update(current.position.x);
      emit(current, "move");
    }
  }

  return { down, move };
}
