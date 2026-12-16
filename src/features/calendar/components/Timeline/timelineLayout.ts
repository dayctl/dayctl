import type { CalendarEvent } from "../../../events/event.types";

export const TIMELINE_WINDOW_THRESHOLD = 120;

const ESTIMATED_HEIGHT = { heading: 20, event: 48 } as const;
const HEADING_GAP = 4;
const ROW_GAP = 2;
const GROUP_GAP = 12;

export interface TimelineRow {
  event: CalendarEvent;
  occurrenceDate: Date;
}

export interface TimelineGroup {
  key: string;
  date: Date;
  rows: readonly TimelineRow[];
}

export type TimelineItem =
  | { kind: "heading"; key: string; gap: number; group: TimelineGroup }
  | { kind: "event"; key: string; gap: number; row: TimelineRow };

export interface TimelineLayout {
  offsets: number[];
  total: number;
}

export function buildTimelineItems(groups: readonly TimelineGroup[]): TimelineItem[] {
  const items: TimelineItem[] = [];

  groups.forEach((group, groupIndex) => {
    const lastGroup = groupIndex === groups.length - 1;

    items.push({ kind: "heading", key: `heading:${group.key}`, gap: HEADING_GAP, group });

    group.rows.forEach((row, rowIndex) => {
      const lastRow = rowIndex === group.rows.length - 1;

      items.push({
        kind: "event",
        key: row.event.id,
        gap: lastRow ? (lastGroup ? 0 : GROUP_GAP) : ROW_GAP,
        row,
      });
    });
  });

  return items;
}

function averageHeights(items: readonly TimelineItem[], heights: ReadonlyMap<string, number>) {
  const sums = { heading: [0, 0], event: [0, 0] };

  for (const item of items) {
    const height = heights.get(item.key);

    if (height !== undefined) {
      sums[item.kind][0] += height;
      sums[item.kind][1] += 1;
    }
  }

  return {
    heading: sums.heading[1] ? sums.heading[0] / sums.heading[1] : ESTIMATED_HEIGHT.heading,
    event: sums.event[1] ? sums.event[0] / sums.event[1] : ESTIMATED_HEIGHT.event,
  };
}

export function layoutTimelineItems(
  items: readonly TimelineItem[],
  heights: ReadonlyMap<string, number>,
): TimelineLayout {
  const estimates = averageHeights(items, heights);
  const offsets = [0];

  for (const item of items) {
    offsets.push(
      offsets[offsets.length - 1] + (heights.get(item.key) ?? estimates[item.kind]) + item.gap,
    );
  }

  return { offsets, total: offsets[offsets.length - 1] };
}

export function findVisibleItems(
  { offsets }: TimelineLayout,
  top: number,
  bottom: number,
): { start: number; end: number } {
  const count = offsets.length - 1;
  let low = 0;
  let high = count;

  while (low < high) {
    const middle = (low + high) >> 1;

    if (offsets[middle + 1] <= top) low = middle + 1;
    else high = middle;
  }

  const start = low;
  let end = start;

  while (end < count && offsets[end] < bottom) end += 1;

  return { start, end };
}
