import { calendarDateToLocalDate } from "../../../shared/calendarDate";
import { GESTURE_IGNORED_SELECTOR } from "./calendarGestureConfig";
import { getPointedDate } from "./calendarGestureTarget";
import { getSlotMinute } from "./timeGridGeometry";

export type CalendarCommandTarget =
  | {
      kind: "event";
      eventId: string;
      date: Date;
      source: "calendar" | "timeline";
    }
  | {
      kind: "slot";
      date: Date;
      minute?: number;
      allDay?: boolean;
    };

const TARGET_SELECTOR = "[data-timeline-event], [data-gesture]";

export function resolveCommandTarget(
  element: Element,
  x: number,
  y: number,
): CalendarCommandTarget | null {
  if (element.closest(GESTURE_IGNORED_SELECTOR)) return null;

  const target = element.closest<HTMLElement>(TARGET_SELECTOR);
  const { gesture, eventId, timelineEvent, date } = target?.dataset ?? {};

  if (!target || !date) return null;

  if (timelineEvent) {
    return {
      kind: "event",
      eventId: timelineEvent,
      date: calendarDateToLocalDate(date),
      source: "timeline",
    };
  }

  const day = calendarDateToLocalDate(getPointedDate(target, date, x));

  if ((gesture === "event" || gesture === "resize") && eventId) {
    return { kind: "event", eventId, date: day, source: "calendar" };
  }

  if (gesture === "slot") {
    return { kind: "slot", date: day, minute: getSlotMinute(target, y) };
  }

  if (gesture === "day" || gesture === "allday") {
    return { kind: "slot", date: day, allDay: gesture === "allday" };
  }

  return null;
}
