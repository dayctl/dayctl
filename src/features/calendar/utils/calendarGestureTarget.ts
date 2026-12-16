import type { CalendarDragSession, CalendarPointerPosition } from "./calendarGesture.types";
import { CALENDAR_GESTURE as config, GESTURE_IGNORED_SELECTOR } from "./calendarGestureConfig";
import { addCalendarDays, calendarDaysBetween } from "../../events/utils/eventDate";

export function isReservedStart(source: Element, event: PointerEvent): boolean {
  const atEdge =
    event.pointerType !== "mouse" &&
    (event.clientX < config.edge || event.clientX > window.innerWidth - config.edge);

  return atEdge || source.closest(GESTURE_IGNORED_SELECTOR) !== null;
}

export function getGestureTarget(source: Element): HTMLElement | null {
  if (source.closest(GESTURE_IGNORED_SELECTOR)) {
    return null;
  }

  const handle = source.closest<HTMLElement>('[data-gesture="resize"], [data-gesture="event"]');

  if (handle) {
    return handle;
  }

  if (source.closest("button:not([data-gesture-pass])")) {
    return null;
  }

  return source.closest<HTMLElement>("[data-gesture]");
}

export function getPointedDate(target: HTMLElement, date: string, x: number): string {
  const { rangeStart, rangeEnd } = target.dataset;

  if (!rangeStart || !rangeEnd) return date;

  const dayCount = calendarDaysBetween(rangeStart, rangeEnd) + 1;

  if (dayCount <= 1) return date;

  const bounds = target.getBoundingClientRect();
  const column = Math.floor(((x - bounds.left) / bounds.width) * dayCount);

  return addCalendarDays(rangeStart, Math.max(0, Math.min(dayCount - 1, column)));
}

export function getManipulation(
  target: HTMLElement | null,
  origin: CalendarPointerPosition,
): CalendarDragSession | null {
  const { gesture, draggable, eventId = "", date, edge } = target?.dataset ?? {};

  if (!target || !date) {
    return null;
  }

  const sourceDate = getPointedDate(target, date, origin.x);
  const session = { eventId, sourceDate, origin, position: origin };

  if (gesture === "resize") {
    return { ...session, kind: edge === "start" ? "resize-start" : "resize-end" };
  }

  if (gesture === "event") {
    return draggable === "true" ? { ...session, kind: "move" } : null;
  }

  return gesture === "slot" || gesture === "day" || gesture === "allday"
    ? { ...session, kind: "create" }
    : null;
}
