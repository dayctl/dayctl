import { useLayoutEffect, useRef, type RefObject } from "react";
import { flushSync } from "react-dom";
import { attachPointerListeners } from "../../../shared/interactions/pointerListeners";
import { createClickSuppressor } from "../../../shared/interactions/clickSuppressor";
import type { CalendarDragPhase, CalendarGestureHandlers } from "../utils/calendarGesture.types";
import { LONG_PRESS_MS } from "../utils/calendarGestureConfig";
import { createEdgePager, EDGE_PAGING } from "../utils/calendarEdgePaging";
import { createCalendarPagerController } from "../utils/calendarPagerController";
import { createCalendarGesturePointerHandlers } from "../utils/calendarGesturePointerHandlers";
import { settleGesture } from "../utils/calendarGestureRelease";
import { attachCalendarWheelPaging } from "../utils/calendarWheelPaging";
import { useWeekStart } from "../../../app/preferences/useWeekStart";
import { trackGesture } from "../utils/calendarGestureSession";
import type { CalendarGesture as Gesture } from "../utils/calendarGestureSession";

export type { CalendarGestureHandlers as GestureHandlers } from "../utils/calendarGesture.types";
export { LONG_PRESS_MS };

export function useCalendarGestures(
  ref: RefObject<HTMLElement | null>,
  handlers: CalendarGestureHandlers,
  alignmentRevision = 0,
) {
  const weekStart = useWeekStart();
  const handlersRef = useRef(handlers);
  const alignmentRef = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    handlersRef.current = handlers;
  });

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;

    const controller = new AbortController();
    const { signal } = controller;
    const clicks = createClickSuppressor(root);
    const pager = createCalendarPagerController(root);
    const pointers = new Set<number>();

    let gesture: Gesture | null = null;

    const canNavigate = () => handlersRef.current.navigationEnabled !== false;
    const pinching = () => root.dataset.pinchActive === "true";

    const onSwipe = (direction: -1 | 1, count?: number) => {
      if (!canNavigate()) return false;
      if (count === undefined) handlersRef.current.onSwipe(direction);
      else handlersRef.current.onSwipe(direction, count);
      return true;
    };

    const edge = createEdgePager({
      getBounds: () => {
        const { left, right } = root.getBoundingClientRect();
        const content = root.querySelector(".calendar-pager")?.getBoundingClientRect();
        return { left, right, contentLeft: content?.left };
      },
      page: (direction, done) =>
        pager.slide(
          direction,
          !handlersRef.current.snap,
          () => flushSync(() => handlersRef.current.onSwipe(direction)),
          (steppedByDay) => {
            done(steppedByDay ? EDGE_PAGING.dayRepeatMs : undefined);
            if (gesture?.phase === "manipulating") emit(gesture, "move");
          },
        ),
    });

    const wheel = attachCalendarWheelPaging({
      root,
      pager,
      canNavigate: () => canNavigate() && !pinching(),
      isPointerActive: () => gesture !== null,
      onNavigationStart: () => handlersRef.current.onNavigationStart?.(),
      getSnap: () => handlersRef.current.snap ?? false,
      onSwipe,
    });

    function emit(current: Gesture, phase: CalendarDragPhase) {
      if (!current.manipulation) return;

      handlersRef.current.onDrag?.(phase, {
        ...current.manipulation,
        position: current.position,
      });
    }

    function release() {
      const current = gesture;
      gesture = null;

      window.clearTimeout(current?.timer);
      current?.target?.removeAttribute("data-armed");

      return current;
    }

    function suppress(current: Gesture) {
      if (current.pointerType === "pan") clicks.suppressAuxClick();
      else clicks.suppress();
    }

    function cancel() {
      const current = release();
      if (!current) return;

      if (current.phase === "swiping") {
        pager.cancelDrag();
        suppress(current);
      } else if (current.phase === "manipulating") {
        edge.stop();
        pager.finish();
        emit(current, "cancel");
        suppress(current);
      }
    }

    function interrupt() {
      pointers.clear();
      cancel();
    }

    function alignViewport() {
      wheel.reset();

      const current = release();

      pointers.clear();
      edge.stop();
      pager.reset();

      if (!current) return;

      if (current.phase === "manipulating") emit(current, "cancel");
      suppress(current);
    }

    alignmentRef.current = alignViewport;

    const pointer = createCalendarGesturePointerHandlers({
      root,
      handlers: handlersRef,
      pointers,
      pager,
      clicks,
      edge,
      wheel,
      canNavigate,
      getGesture: () => gesture,
      setGesture: (current) => {
        gesture = current;
      },
      release,
      cancel,
      emit,
    });

    function handleUp(event: PointerEvent) {
      pointers.delete(event.pointerId);

      if (!gesture || event.pointerId !== gesture.id) return;

      const { x, y } = gesture.position;
      trackGesture(gesture, event);

      const current = release();
      if (!current) return;

      if (current.phase === "manipulating") {
        if (current.position.x !== x || current.position.y !== y) emit(current, "move");
        edge.stop();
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
        pager.drag(current.position.x - current.origin.x, onSwipe);
      }

      if (current.pointerType === "pan" && current.phase !== "swiping") {
        clicks.suppressAuxClick();
        return;
      }

      settleGesture(current, event.timeStamp, { ...handlersRef.current, onSwipe }, pager, clicks);
    }

    function handleCancel(event: PointerEvent) {
      pointers.delete(event.pointerId);
      if (gesture?.id === event.pointerId) cancel();
    }

    root.addEventListener(
      "calendar:pinch-start",
      () => {
        wheel.cancel();
        interrupt();
        clicks.suppress();
      },
      { signal },
    );

    root.addEventListener("calendar:pinch-end", () => clicks.suppress(), { signal });

    const detach = attachPointerListeners(root, {
      down: (event) => {
        if (!pinching()) pointer.down(event);
      },
      move: (event) => {
        if (!pinching()) pointer.move(event);
      },
      up: handleUp,
      cancel: handleCancel,
      interrupt,
      escape: cancel,
      ownsEscape: () => gesture !== null && gesture.phase !== "pending",
      ownsScroll: () =>
        gesture !== null &&
        (gesture.phase !== "pending" || Boolean(gesture.manipulation?.kind.startsWith("resize"))),
      ownsContextMenu: () => gesture !== null && gesture.pointerType !== "mouse",
    });

    return () => {
      alignmentRef.current = null;

      controller.abort();
      detach();
      wheel.reset();
      edge.stop();

      const current = release();
      if (current?.phase === "manipulating") emit(current, "cancel");

      wheel.dispose();
      pager.dispose();
      clicks.clear();
    };
  }, [ref]);

  useLayoutEffect(() => {
    alignmentRef.current?.();
  }, [alignmentRevision, weekStart]);
}
