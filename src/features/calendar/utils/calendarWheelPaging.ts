import type { createCalendarPagerController } from "./calendarPagerController";

const WHEEL_AXIS_RATIO = 1.25;
const WHEEL_END_MS = 130;

interface WheelGesture {
  axis: "pending" | "horizontal" | "vertical";
  distance: number;
  vertical: number;
  lastAt: number;
  velocity: number;
  lineMode: boolean;
  timer: number;
}

interface WheelPagingOptions {
  root: HTMLElement;
  pager: ReturnType<typeof createCalendarPagerController>;
  canNavigate: () => boolean;
  isPointerActive: () => boolean;
  onNavigationStart: () => void;
  onSwipe: (direction: -1 | 1, count?: number) => void;
  snap?: boolean;
}

export function normalizeWheelDelta(delta: number, mode: number, pageSize: number): number {
  if (mode === 1) return delta * 16;
  if (mode === 2) return delta * pageSize;
  return delta;
}

function horizontalScrollAvailable(target: EventTarget | null, root: HTMLElement, delta: number) {
  let element = target instanceof Element ? target : null;

  while (element && element !== root) {
    const style = window.getComputedStyle(element);
    const scrollable =
      /(auto|scroll)/.test(style.overflowX) && element.scrollWidth > element.clientWidth;

    if (
      scrollable &&
      (delta < 0
        ? element.scrollLeft > 0
        : element.scrollLeft + element.clientWidth < element.scrollWidth)
    ) {
      return true;
    }

    element = element.parentElement;
  }

  return false;
}

export function attachCalendarWheelPaging({
  root,
  pager,
  canNavigate,
  isPointerActive,
  onNavigationStart,
  onSwipe,
  snap = false,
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
    if (current?.axis === "horizontal") pager.cancelDrag(onSwipe);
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
      pager.release(0, 0, onSwipe, snap);
      return;
    }

    pager.release(-current.distance, current.velocity, onSwipe, snap);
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

    const deltaX = normalizeWheelDelta(event.deltaX, event.deltaMode, root.clientWidth);
    const deltaY = normalizeWheelDelta(event.deltaY, event.deltaMode, root.clientHeight);
    const x = event.shiftKey && deltaX === 0 ? deltaY : deltaX;
    const y = event.shiftKey ? 0 : deltaY;

    if (x !== 0 && horizontalScrollAvailable(event.target, root, x)) {
      cancel();
      return;
    }

    if (
      performance.now() < suppressHorizontalUntil &&
      Math.abs(x) > Math.abs(y) * WHEEL_AXIS_RATIO
    ) {
      suppressHorizontalUntil = performance.now() + WHEEL_END_MS;

      if (event.cancelable) {
        event.preventDefault();
      }

      return;
    }

    if (!gesture) {
      gesture = {
        axis: "pending",
        distance: 0,
        vertical: 0,
        lastAt: performance.now(),
        velocity: 0,
        lineMode: event.deltaMode === 1,
        timer: 0,
      };
    }

    const current = gesture;
    current.distance += x;
    current.vertical += y;
    current.lineMode ||= event.deltaMode === 1;

    if (current.axis === "pending") {
      if (Math.abs(current.distance) > Math.abs(current.vertical) * WHEEL_AXIS_RATIO) {
        current.axis = "horizontal";
        pager.finish();
        onNavigationStart();
      } else if (Math.abs(current.vertical) > Math.abs(current.distance) * WHEEL_AXIS_RATIO) {
        current.axis = "vertical";
      }
    }

    const now = performance.now();
    current.velocity = (x / Math.max(1, now - current.lastAt)) * -1;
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
