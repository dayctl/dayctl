import type { CalendarEvent } from "../../events/event.types";
import { getDateKey } from "../../../shared/calendarDate";
import { getAllDaySegment } from "./calendarSelection";
import type { AllDayCalendarSelection } from "./calendarSelection";

export const MONTH_DEFAULT_EVENT_LANES = 3;

export function getMonthLaneCapacity(
  rowHeight: number,
  top: number,
  lane: number,
  gap: number,
  moreRowHeight: number,
) {
  return Math.max(1, Math.floor((rowHeight - top - moreRowHeight) / (lane + gap)));
}

export interface MonthWeekDay {
  date: Date;
  events: readonly CalendarEvent[];
}

export interface MonthWeekEvent {
  event: CalendarEvent;
  startColumn: number;
  endColumn: number;
  lane: number;
}

export interface MonthWeekLayout {
  events: MonthWeekEvent[];
  hiddenCounts: number[];
  draftLane: number | null;
}

export function getMonthWeekLayout(
  days: readonly MonthWeekDay[],
  draft: AllDayCalendarSelection | null = null,
  maxLanes = MONTH_DEFAULT_EVENT_LANES,
): MonthWeekLayout {
  const candidates = new Map<string, MonthWeekEvent>();

  days.forEach(({ events }, column) => {
    for (const event of events) {
      const existing = candidates.get(event.id);

      if (existing) {
        existing.endColumn = column + 1;
      } else {
        candidates.set(event.id, {
          event,
          startColumn: column,
          endColumn: column + 1,
          lane: -1,
        });
      }
    }
  });

  const ordered = [...candidates.values()].sort(
    (a, b) =>
      a.startColumn - b.startColumn ||
      b.endColumn - b.startColumn - (a.endColumn - a.startColumn) ||
      Number(Boolean(b.event.allDay)) - Number(Boolean(a.event.allDay)) ||
      a.event.startsAt.localeCompare(b.event.startsAt) ||
      a.event.id.localeCompare(b.event.id),
  );

  const occupied = Array.from({ length: maxLanes }, () => Array<boolean>(days.length).fill(false));

  const hiddenCounts = Array<number>(days.length).fill(0);
  const positioned: MonthWeekEvent[] = [];

  let draftLane: number | null = null;
  if (draft) {
    const laneIndex = occupied.findIndex((lane) =>
      days.every(({ date }, column) => {
        return !getAllDaySegment(draft, getDateKey(date)) || !lane[column];
      }),
    );
    if (laneIndex >= 0) {
      draftLane = laneIndex;
      days.forEach(({ date }, column) => {
        if (getAllDaySegment(draft, getDateKey(date))) {
          occupied[laneIndex][column] = true;
        }
      });
    }
  }

  for (const candidate of ordered) {
    const { startColumn, endColumn } = candidate;

    const lane = occupied.findIndex((columns) =>
      columns.slice(startColumn, endColumn).every((used) => !used),
    );

    if (lane === -1) {
      for (let column = startColumn; column < endColumn; column += 1) {
        hiddenCounts[column] += 1;
      }

      continue;
    }

    for (let column = startColumn; column < endColumn; column += 1) {
      occupied[lane][column] = true;
    }

    positioned.push({
      ...candidate,
      lane,
    });
  }

  return {
    events: positioned,
    hiddenCounts,
    draftLane,
  };
}
