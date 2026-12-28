import type {
  CalendarDragSession,
  CalendarGesturePhase,
  CalendarPointerPosition,
} from "./calendarGesture.types";
import { CALENDAR_GESTURE as config } from "./calendarGestureConfig";

export interface CalendarGesture {
  id: number;
  pointerType: string;
  origin: CalendarPointerPosition;
  position: CalendarPointerPosition;
  trail: { x: number; time: number }[];
  target: HTMLElement | null;
  manipulation: CalendarDragSession | null;
  phase: CalendarGesturePhase;
  timer?: number;
}

export function createGesture(
  event: PointerEvent,
  target: HTMLElement | null,
  manipulation: CalendarDragSession | null,
  pointerType = event.pointerType,
): CalendarGesture {
  const position = { x: event.clientX, y: event.clientY };

  return {
    id: event.pointerId,
    pointerType,
    origin: position,
    position,
    trail: [{ x: position.x, time: event.timeStamp }],
    target,
    manipulation,
    phase: "pending",
  };
}

export function trackGesture(gesture: CalendarGesture, event: PointerEvent): void {
  gesture.position = { x: event.clientX, y: event.clientY };
  gesture.trail.push({ x: event.clientX, time: event.timeStamp });

  while (
    gesture.trail.length > 2 &&
    event.timeStamp - gesture.trail[1].time > config.velocityWindowMs
  ) {
    gesture.trail.shift();
  }
}

export function getGestureVelocity(gesture: CalendarGesture, time: number): number {
  const first = gesture.trail[0];

  return (gesture.position.x - first.x) / Math.max(1, time - first.time);
}

export function ownsScroll(gesture: CalendarGesture | null): boolean {
  if (!gesture) return false;

  return gesture.phase !== "pending" || Boolean(gesture.manipulation?.kind.startsWith("resize"));
}

export function disarm(gesture: CalendarGesture): void {
  window.clearTimeout(gesture.timer);
  gesture.target?.removeAttribute("data-armed");
}

export function getDragSession({ manipulation, position }: CalendarGesture) {
  return manipulation && { ...manipulation, position };
}
