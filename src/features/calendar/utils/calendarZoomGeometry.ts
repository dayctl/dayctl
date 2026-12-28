import { calendarDateToLocalDate } from "../../../shared/calendarDate";
import { addCalendarDays, calendarDaysBetween } from "../../events/utils/eventDate";

export interface CalendarGesturePoint {
  x: number;
  y: number;
}

export function getPointerDistance(first: CalendarGesturePoint, second: CalendarGesturePoint) {
  return Math.hypot(first.x - second.x, first.y - second.y);
}

export function getPointerCenter(first: CalendarGesturePoint, second: CalendarGesturePoint) {
  return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
}

export function getCalendarFocalDate(
  root: HTMLElement,
  point: CalendarGesturePoint,
  fallback: Date,
): Date {
  const found =
    typeof document.elementFromPoint === "function"
      ? document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>("[data-date]")
      : null;
  const target = found && root.contains(found) ? found : null;
  const start = target?.dataset.rangeStart;
  const end = target?.dataset.rangeEnd;

  if (start && end && target) {
    const span = calendarDaysBetween(start, end) + 1;
    const bounds = target.getBoundingClientRect();
    const column = bounds.width
      ? Math.max(0, Math.min(span - 1, Math.floor(((point.x - bounds.left) / bounds.width) * span)))
      : 0;

    return calendarDateToLocalDate(addCalendarDays(start, column));
  }

  const key = target?.dataset.date;
  return key ? calendarDateToLocalDate(key) : fallback;
}
