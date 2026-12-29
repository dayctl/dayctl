import { getDateKey } from "../../../shared/calendarDate";
import type { CalendarEvent, CreateEventInput } from "../../events/event.types";
import { addCalendarDays, calendarDaysBetween } from "../../events/utils/eventDate";
import {
  moveEventByDays,
  moveTimedEvent,
  resizeTimedEvent,
  toEventInput,
} from "../../events/utils/eventMove";
import type { CalendarManipulationKind } from "./calendarGesture.types";
import {
  getAllDaySelection,
  getTimePointOffset,
  getTimedSelection,
  isValidSelection,
  shiftTimePoint,
} from "./calendarSelection";
import type { CalendarSelection, CalendarTimePoint } from "./calendarSelection";
import { MINUTES_PER_DAY, SNAP_MINUTES } from "./timeGridConfig";
import { getMinuteOfDay } from "./timeGridLayout";

export interface CalendarDropTarget {
  type: "slot" | "day" | "allday" | "date";
  date: string;
  minute: number;
}

export interface CalendarCreateSource {
  kind: "create";
  type: CalendarDropTarget["type"];
  origin: CalendarTimePoint;
}

export interface CalendarEventSource {
  kind: Exclude<CalendarManipulationKind, "create">;
  event: CalendarEvent;
  type: CalendarDropTarget["type"];
  date: string;
  grabOffset: number;
  incoming?: boolean;
}

export type CalendarManipulationSource = CalendarCreateSource | CalendarEventSource;

export interface CalendarManipulationResult {
  selection: CalendarSelection | null;
  input: CreateEventInput | null;
}

export function getGrabOffset(event: CalendarEvent, grab: CalendarTimePoint): number {
  if (event.allDay) {
    return 0;
  }

  const start = new Date(event.startsAt);

  return getTimePointOffset({ date: getDateKey(start), minute: getMinuteOfDay(start) }, grab);
}

export function canGrab(
  event: CalendarEvent,
  kind: CalendarEventSource["kind"],
  type: CalendarDropTarget["type"],
): boolean {
  if (kind !== "move") {
    return !event.allDay && type === "slot";
  }

  return type === "slot" ? !event.allDay : type === "day" || Boolean(event.allDay);
}

export function proposeEvent(
  source: CalendarEventSource,
  target: CalendarDropTarget | null,
  snap = SNAP_MINUTES,
): CreateEventInput | null {
  if (target && source.incoming && target.type !== "slot") {
    return {
      ...toEventInput(source.event),
      allDay: true,
      startsAt: target.date,
      endsAt: addCalendarDays(target.date, 1),
    };
  }

  if (!target || (target.type !== source.type && target.type !== "date")) {
    return null;
  }

  const { kind, event } = source;

  try {
    if (target.type === "date") {
      const start = event.allDay ? event.startsAt : getDateKey(new Date(event.startsAt));

      return kind === "move"
        ? moveEventByDays(event, calendarDaysBetween(start, target.date))
        : null;
    }

    if (kind !== "move") {
      const minute = Math.max(
        0,
        Math.min(MINUTES_PER_DAY, Math.round(target.minute / snap) * snap),
      );

      return resizeTimedEvent(
        event,
        kind === "resize-start" ? "start" : "end",
        target.date,
        minute,
        Math.min(snap, SNAP_MINUTES),
      );
    }

    if (target.type !== "slot") {
      return moveEventByDays(event, calendarDaysBetween(source.date, target.date));
    }

    const raw = shiftTimePoint(target, -source.grabOffset);
    const start = shiftTimePoint(
      { date: raw.date, minute: Math.round(raw.minute / snap) * snap },
      0,
    );

    return moveTimedEvent(event, start.date, start.minute);
  } catch {
    return null;
  }
}

function proposeSelection(
  source: CalendarCreateSource,
  target: CalendarDropTarget | null,
  snap: number,
): CalendarSelection | null {
  if (!target || target.type !== source.type) {
    return null;
  }

  const selection =
    target.type === "slot"
      ? getTimedSelection(source.origin, target, snap)
      : getAllDaySelection(source.origin.date, target.date);

  return selection && isValidSelection(selection) ? selection : null;
}

export function resolveManipulation(
  source: CalendarManipulationSource,
  target: CalendarDropTarget | null,
  snap = SNAP_MINUTES,
): CalendarManipulationResult {
  return source.kind === "create"
    ? { selection: proposeSelection(source, target, snap), input: null }
    : { selection: null, input: proposeEvent(source, target, snap) };
}
