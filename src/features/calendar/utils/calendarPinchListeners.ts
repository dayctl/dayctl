import type { CalendarGesturePoint } from "./calendarZoomGeometry";
import { getPointerCenter, getPointerDistance } from "./calendarZoomGeometry";
import { TIME_GRID_ZOOM } from "./calendarZoomConfig";
import { normalizeWheelDelta } from "./calendarWheelPaging";
import type { createCalendarPinchSession } from "./calendarPinchSession";
import {
  attachPinchEvents,
  consumeEvent as consume,
  getNativePoint,
  getPointerPoint,
} from "./calendarPinchEvents";
import type { NativeGestureEvent } from "./calendarPinchEvents";

type PinchSource = "touch" | "native" | "wheel";

type PinchSession = ReturnType<typeof createCalendarPinchSession>;

interface PinchListenerOptions {
  root: HTMLElement;
  canZoom: () => boolean;
  createSession: () => PinchSession;
  onStart: () => void;
}

const WHEEL_END_MS = 240;

export function attachCalendarPinchListeners({
  root,
  canZoom,
  createSession,
  onStart,
}: PinchListenerOptions) {
  const pointers = new Map<number, CalendarGesturePoint>();

  let source: PinchSource | null = null;
  let session: PinchSession | null = null;
  let startDistance = 0;
  let wheelDistance = 0;
  let wheelTimer = 0;
  let suppressWheelUntil = 0;

  function start(next: PinchSource) {
    if (source) return source === next;
    if (!canZoom()) return false;

    source = next;
    session = createSession();

    root.dataset.pinchActive = "true";

    onStart();
    root.dispatchEvent(new Event("calendar:pinch-start"));

    return true;
  }

  function finish(cancelled = false) {
    if (!source) return;

    if (cancelled) session?.cancel();
    else session?.finish();

    if (source !== "wheel") {
      suppressWheelUntil = performance.now() + WHEEL_END_MS;
    }

    session = null;
    source = null;
    wheelDistance = 0;
    window.clearTimeout(wheelTimer);

    delete root.dataset.pinchActive;

    root.dispatchEvent(new Event("calendar:pinch-end"));
  }

  function handleDown(event: PointerEvent) {
    if (event.pointerType !== "touch" || !canZoom()) return;

    pointers.set(event.pointerId, getPointerPoint(event));

    if (pointers.size === 2) {
      const [first, second] = [...pointers.values()];

      startDistance = getPointerDistance(first, second);

      if (startDistance > 0) start("touch");
    }
  }

  function handleMove(event: PointerEvent) {
    if (!pointers.has(event.pointerId)) return;

    pointers.set(event.pointerId, getPointerPoint(event));

    if (source !== "touch" || pointers.size !== 2) return;

    consume(event);

    if (!canZoom()) {
      finish(true);
      return;
    }

    const [first, second] = [...pointers.values()];

    session?.update(
      getPointerDistance(first, second) / startDistance,
      getPointerCenter(first, second),
    );
  }

  function handleEnd(event: PointerEvent) {
    pointers.delete(event.pointerId);

    if (source === "touch" && pointers.size < 2) {
      finish(event.type === "pointercancel");
    }
  }

  function handleNativeStart(event: Event) {
    if (start("native") || source) consume(event);
  }

  function handleNativeChange(event: NativeGestureEvent) {
    if (!source) return;

    consume(event);

    if (source !== "native") return;

    if (!canZoom()) {
      finish(true);
      return;
    }

    session?.update(event.scale ?? 1, getNativePoint(event, root));
  }

  function handleNativeEnd(event: Event) {
    if (source) consume(event);
    if (source === "native") finish();
  }

  function handleWheel(event: WheelEvent) {
    if (!event.ctrlKey || event.metaKey || event.altKey) return;

    if (source && source !== "wheel") {
      consume(event);
      return;
    }

    if (performance.now() < suppressWheelUntil) {
      if (canZoom()) consume(event);
      return;
    }

    if (!canZoom() || !start("wheel")) return;

    consume(event);

    wheelDistance += normalizeWheelDelta(event.deltaY, event.deltaMode, root.clientHeight);

    session?.update(Math.exp(-wheelDistance * TIME_GRID_ZOOM.wheelSensitivity), {
      x: event.clientX,
      y: event.clientY,
    });

    window.clearTimeout(wheelTimer);
    wheelTimer = window.setTimeout(() => finish(), WHEEL_END_MS);
  }

  function holdTouch(event: TouchEvent) {
    if (source && event.touches.length > 1) consume(event);
  }

  function cancel() {
    pointers.clear();
    finish(true);
  }

  const detach = attachPinchEvents(root, {
    down: handleDown,
    move: handleMove,
    end: handleEnd,
    nativeStart: handleNativeStart,
    nativeChange: handleNativeChange,
    nativeEnd: handleNativeEnd,
    wheel: handleWheel,
    touch: holdTouch,
    cancel,
  });

  return () => {
    cancel();
    detach();
  };
}
