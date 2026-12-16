import type { CalendarEvent } from "../../events/event.types";

import { addDays } from "../../../shared/calendarDate";

import { MINUTES_PER_DAY, SNAP_MINUTES } from "./timeGridConfig";
import { clipGridInterval, FULL_DAY_RANGE } from "./timeGridGeometry";
import type { TimeGridRange } from "./timeGridGeometry";
export { MINUTES_PER_DAY, HOUR_HEIGHT } from "./timeGridConfig";

interface EventSegment {
  event: CalendarEvent;
  startMinute: number;
  endMinute: number;
}

export interface PositionedEvent extends EventSegment {
  column: number;
  columnCount: number;
  columnSpan: number;
}

export function getMinuteOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
}

interface TimedInterval {
  start: Date;
  end: Date;
  startTime: number;
  endTime: number;
}

const timedIntervals = new WeakMap<CalendarEvent, TimedInterval | null>();

function getTimedInterval(event: CalendarEvent): TimedInterval | null {
  const cached = timedIntervals.get(event);

  if (cached !== undefined) return cached;

  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);
  const interval =
    event.allDay ||
    !Number.isFinite(start.getTime()) ||
    !Number.isFinite(end.getTime()) ||
    end < start
      ? null
      : { start, end, startTime: start.getTime(), endTime: end.getTime() };

  timedIntervals.set(event, interval);

  return interval;
}

function getEventSegments(date: Date, events: readonly CalendarEvent[]): EventSegment[] {
  const dayStart = new Date(date);
  dayStart.setHours(0, 0, 0, 0);

  const dayEnd = addDays(dayStart, 1);
  const dayStartTime = dayStart.getTime();
  const dayEndTime = dayEnd.getTime();

  const segments: EventSegment[] = [];

  for (const event of events) {
    const interval = getTimedInterval(event);

    if (
      !interval ||
      interval.endTime < dayStartTime ||
      (interval.endTime === dayStartTime && interval.startTime < interval.endTime) ||
      interval.startTime >= dayEndTime
    ) {
      continue;
    }

    const { start, end } = interval;

    const startMinute = start <= dayStart ? 0 : getMinuteOfDay(start);

    const instant = end.getTime() === start.getTime();
    const endMinute = instant
      ? Math.min(MINUTES_PER_DAY, startMinute + SNAP_MINUTES)
      : end >= dayEnd
        ? MINUTES_PER_DAY
        : getMinuteOfDay(end);

    if (endMinute <= startMinute) {
      continue;
    }

    segments.push({
      event,
      startMinute,
      endMinute,
    });
  }

  return segments.sort(
    (first, second) =>
      first.startMinute - second.startMinute ||
      second.endMinute - first.endMinute ||
      first.event.id.localeCompare(second.event.id),
  );
}

export function countEventsOutsideVisibleHours(
  dates: readonly Date[],
  events: readonly CalendarEvent[],
  range: TimeGridRange,
): number {
  const hidden = new Set<string>();

  for (const date of dates) {
    for (const segment of getEventSegments(date, events)) {
      if (segment.startMinute < range.startMinute || segment.endMinute > range.endMinute) {
        hidden.add(segment.event.id);
      }
    }
  }

  return hidden.size;
}

export function layoutDayEvents(
  date: Date,
  events: readonly CalendarEvent[],
  range: TimeGridRange = FULL_DAY_RANGE,
): PositionedEvent[] {
  const segments = getEventSegments(date, events);

  const result: PositionedEvent[] = [];

  let group: Array<{
    segment: EventSegment;
    visible: { startMinute: number; endMinute: number };
    column: number;
  }> = [];
  let columnEnds: number[] = [];
  let groupEnd = -1;

  function flushGroup() {
    const columnCount = columnEnds.length;

    for (const { segment, visible, column } of group) {
      const blockingColumns = group
        .filter(
          (other) =>
            other.column > column &&
            other.visible.startMinute < visible.endMinute &&
            other.visible.endMinute > visible.startMinute,
        )
        .map((other) => other.column);
      const columnSpan = Math.min(columnCount, ...blockingColumns) - column;

      result.push({ ...segment, column, columnCount, columnSpan });
    }

    group = [];
    columnEnds = [];
    groupEnd = -1;
  }

  for (const segment of segments) {
    const visible = clipGridInterval(segment.startMinute, segment.endMinute, range);

    if (!visible) {
      continue;
    }

    if (visible.startMinute >= groupEnd) {
      flushGroup();
    }

    let column = columnEnds.findIndex((end) => end <= visible.startMinute);

    if (column === -1) {
      column = columnEnds.length;
    }

    columnEnds[column] = visible.endMinute;

    groupEnd = Math.max(groupEnd, visible.endMinute);

    group.push({ segment, visible, column });
  }

  flushGroup();

  return result;
}
