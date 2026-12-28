export type NativeGestureEvent = Event & {
  scale?: number;
  clientX?: number;
  clientY?: number;
};

interface PinchEventHandlers {
  down: (event: PointerEvent) => void;
  move: (event: PointerEvent) => void;
  end: (event: PointerEvent) => void;
  nativeStart: (event: Event) => void;
  nativeChange: (event: NativeGestureEvent) => void;
  nativeEnd: (event: Event) => void;
  wheel: (event: WheelEvent) => void;
  touch: (event: TouchEvent) => void;
  cancel: () => void;
}

export function consumeEvent(event: Event) {
  if (event.cancelable) event.preventDefault();
  event.stopPropagation();
}

export function getPointerPoint(event: PointerEvent) {
  return { x: event.clientX, y: event.clientY };
}

export function getNativePoint(event: NativeGestureEvent, root: HTMLElement) {
  const bounds = root.getBoundingClientRect();

  return {
    x: event.clientX ?? bounds.left + bounds.width / 2,
    y: event.clientY ?? bounds.top + bounds.height / 2,
  };
}

export function attachPinchEvents(root: HTMLElement, handlers: PinchEventHandlers) {
  const controller = new AbortController();
  const { signal } = controller;
  const blocking = { passive: false, signal };

  root.addEventListener("pointerdown", handlers.down, { signal });
  window.addEventListener("pointermove", handlers.move, blocking);
  window.addEventListener("pointerup", handlers.end, { signal });
  window.addEventListener("pointercancel", handlers.end, { signal });
  window.addEventListener("lostpointercapture", handlers.end, { signal });

  root.addEventListener("gesturestart", handlers.nativeStart, { signal });
  root.addEventListener("gesturechange", handlers.nativeChange, { signal });
  root.addEventListener("gestureend", handlers.nativeEnd, { signal });

  root.addEventListener("wheel", handlers.wheel, blocking);
  root.addEventListener("touchstart", handlers.touch, blocking);
  root.addEventListener("touchmove", handlers.touch, blocking);

  window.addEventListener("blur", handlers.cancel, { signal });
  document.addEventListener("visibilitychange", handlers.cancel, { signal });

  return () => controller.abort();
}
