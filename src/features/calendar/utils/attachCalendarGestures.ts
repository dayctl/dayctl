import type { RefObject } from "react";
import { flushSync } from "react-dom";
import { attachPointerListeners } from "../../../shared/interactions/pointerListeners";
import { createClickSuppressor } from "../../../shared/interactions/clickSuppressor";
import type { CalendarDragPhase, CalendarGestureHandlers } from "./calendarGesture.types";
import { createEdgePager, EDGE_PAGING, readPagerBounds } from "./calendarEdgePaging";
import { createCalendarPagerController } from "./calendarPagerController";
import { createCalendarGesturePointerHandlers } from "./calendarGesturePointerHandlers";
import { finishGesture, suppressClicks } from "./calendarGestureRelease";
import { attachCalendarWheelPaging } from "./calendarWheelPaging";
import { disarm, getDragSession, ownsScroll, trackGesture } from "./calendarGestureSession";
import type { CalendarGesture as Gesture } from "./calendarGestureSession";

export function attachCalendarGestures(
  root: HTMLElement,
  handlersRef: RefObject<CalendarGestureHandlers>,
) {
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
    getBounds: () => readPagerBounds(root),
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
    const session = getDragSession(current);

    if (session) handlersRef.current.onDrag?.(phase, session);
  }

  function release() {
    const current = gesture;

    gesture = null;
    if (current) disarm(current);

    return current;
  }

  const suppress = (current: Gesture) => suppressClicks(clicks, current);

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

    trackGesture(gesture, event);

    const current = release();
    if (!current) return;

    finishGesture(current, event.timeStamp, {
      handlers: { ...handlersRef.current, onSwipe },
      canNavigate,
      pager,
      clicks,
      stopEdge: edge.stop,
      emit,
      suppress,
    });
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
    ownsScroll: () => ownsScroll(gesture),
    ownsContextMenu: () => gesture !== null && gesture.pointerType !== "mouse",
  });

  function dispose() {
    controller.abort();
    detach();
    wheel.reset();
    edge.stop();

    const current = release();
    if (current?.phase === "manipulating") emit(current, "cancel");

    wheel.dispose();
    pager.dispose();
    clicks.clear();
  }

  return { align: alignViewport, dispose };
}
