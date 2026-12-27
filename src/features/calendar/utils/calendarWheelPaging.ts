import type { createCalendarPagerController } from "./calendarPagerController";
import { canNestedScrollerConsume, getHorizontalScrollables } from "./calendarWheelScrollOwnership";

const WHEEL_AXIS_RATIO = 1.25;
const WHEEL_END_MS = 130;

interface WheelGesture {
  axis: "pending" | "horizontal" | "vertical";
  distance: number;
  vertical: number;
  lastAt: number;
  velocity: number;
  timer: number;
  scrollables: HTMLElement[];
}

interface WheelPagingOptions {
  root: HTMLElement;
  pager: ReturnType<typeof createCalendarPagerController>;
  canNavigate: () => boolean;
  isPointerActive: () => boolean;
  onNavigationStart: () => void;
  onSwipe: (direction: -1 | 1, count?: number) => void;
  getSnap?: () => boolean;
}

export function normalizeWheelDelta(delta: number, mode: number, pageSize: number): number {
  if (mode === 1) return delta * 16;
  if (mode === 2) return delta * pageSize;
  return delta;
}

export function attachCalendarWheelPaging({
  root,
  pager,
  canNavigate,
  isPointerActive,
  onNavigationStart,
  onSwipe,
  getSnap = () => false,
}: WheelPagingOptions): {
  cancel: () => void;
  reset: () => void;
  dispose: () => void;
} {
  let gesture: WheelGesture | null = null;
  let suppressHorizontalUntil = 0;

  function clearGesture() {
    window.clearTimeout(gesture?.timer);
    gesture = null;
  }

  function cancel() {
    const current = gesture;
    clearGesture();

    if (current?.axis === "horizontal") {
      pager.cancelDrag();
    }
  }

  function reset() {
    if (gesture?.axis === "horizontal") {
      suppressHorizontalUntil = performance.now() + WHEEL_END_MS;
    }

    clearGesture();
  }

  function finish() {
    const current = gesture;
    clearGesture();

    if (!current || current.axis !== "horizontal") return;

    if (!canNavigate()) {
      pager.cancelDrag();
      return;
    }

    pager.release(-current.distance, current.velocity, onSwipe, getSnap());
  }

  function handleWheel(event: WheelEvent) {
    if (
      !root.contains(event.target as Node) ||
      event.defaultPrevented ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      !canNavigate() ||
      isPointerActive()
    ) {
      cancel();
      return;
    }

    const now = performance.now();
    const pageMode = event.deltaMode === 2;

    const deltaX = normalizeWheelDelta(
      event.deltaX,
      event.deltaMode,
      pageMode ? root.clientWidth : 0,
    );
    const deltaY = normalizeWheelDelta(
      event.deltaY,
      event.deltaMode,
      pageMode ? root.clientHeight : 0,
    );

    const x = event.shiftKey && deltaX === 0 ? deltaY : deltaX;
    const y = event.shiftKey ? 0 : deltaY;
    const scrollables =
      x !== 0 && gesture?.axis !== "horizontal" && gesture?.axis !== "vertical"
        ? (gesture?.scrollables ?? getHorizontalScrollables(event.target, root))
        : [];

    if (
      x !== 0 &&
      gesture?.axis !== "horizontal" &&
      gesture?.axis !== "vertical" &&
      canNestedScrollerConsume(scrollables, x)
    ) {
      cancel();
      return;
    }

    if (now < suppressHorizontalUntil && Math.abs(x) > Math.abs(y) * WHEEL_AXIS_RATIO) {
      suppressHorizontalUntil = now + WHEEL_END_MS;

      if (event.cancelable) event.preventDefault();

      return;
    }

    if (!gesture) {
      gesture = {
        axis: "pending",
        distance: 0,
        vertical: 0,
        lastAt: now,
        velocity: 0,
        timer: 0,
        scrollables,
      };
    }

    const current = gesture;
    current.distance += x;
    current.vertical += y;

    if (current.axis === "pending") {
      if (Math.abs(current.distance) > Math.abs(current.vertical) * WHEEL_AXIS_RATIO) {
        current.axis = "horizontal";
        pager.interrupt();
        onNavigationStart();
      } else if (Math.abs(current.vertical) > Math.abs(current.distance) * WHEEL_AXIS_RATIO) {
        current.axis = "vertical";
      }
    }

    current.velocity = -x / Math.max(1, now - current.lastAt);
    current.lastAt = now;

    if (current.axis === "horizontal") {
      if (event.cancelable) event.preventDefault();
      pager.drag(-current.distance, onSwipe);
    }

    window.clearTimeout(current.timer);
    current.timer = window.setTimeout(finish, WHEEL_END_MS);
  }

  root.addEventListener("wheel", handleWheel, { passive: false });

  function dispose() {
    root.removeEventListener("wheel", handleWheel);
    clearGesture();
    pager.reset();
  }

  return { cancel, reset, dispose };
}
