import { MINUTES_PER_DAY, SNAP_MINUTES } from "./timeGridConfig";

type GridBounds = Pick<DOMRect, "top" | "height">;

export interface TimeGridRange {
  startMinute: number;
  endMinute: number;
}

export const FULL_DAY_RANGE: TimeGridRange = {
  startMinute: 0,
  endMinute: MINUTES_PER_DAY,
};

export function getGridDuration(range: TimeGridRange): number {
  return range.endMinute - range.startMinute;
}

export function isGridMinuteVisible(minute: number, range: TimeGridRange): boolean {
  return minute >= range.startMinute && minute < range.endMinute;
}

export function getGridMinute(
  bounds: GridBounds,
  clientY: number,
  range: TimeGridRange = FULL_DAY_RANGE,
): number {
  if (
    !Number.isFinite(clientY) ||
    !Number.isFinite(bounds.top) ||
    !Number.isFinite(bounds.height) ||
    bounds.height <= 0
  ) {
    return range.startMinute;
  }

  return range.startMinute + ((clientY - bounds.top) / bounds.height) * getGridDuration(range);
}

export function snapGridMinute(
  minute: number,
  mode: "floor" | "nearest" = "nearest",
  range: TimeGridRange = FULL_DAY_RANGE,
): number {
  const round = mode === "floor" ? Math.floor : Math.round;
  const snapped = round(minute / SNAP_MINUTES) * SNAP_MINUTES;

  return Math.max(range.startMinute, Math.min(range.endMinute - SNAP_MINUTES, snapped));
}

export function readGridRange(column: HTMLElement): TimeGridRange {
  const startMinute = Number(column.dataset.gridStart ?? 0);
  const endMinute = Number(column.dataset.gridEnd ?? MINUTES_PER_DAY);

  if (
    !Number.isInteger(startMinute) ||
    !Number.isInteger(endMinute) ||
    startMinute < 0 ||
    endMinute > MINUTES_PER_DAY ||
    startMinute >= endMinute ||
    startMinute % SNAP_MINUTES !== 0 ||
    endMinute % SNAP_MINUTES !== 0
  ) {
    return FULL_DAY_RANGE;
  }

  return { startMinute, endMinute };
}

export function getSlotMinute(column: HTMLElement, clientY: number): number {
  const range = readGridRange(column);

  return snapGridMinute(
    getGridMinute(column.getBoundingClientRect(), clientY, range),
    "floor",
    range,
  );
}

export function getGridPercent(minutes: number, range: TimeGridRange = FULL_DAY_RANGE): string {
  return `${(minutes / getGridDuration(range)) * 100}%`;
}

export function getGridPosition(minute: number, range: TimeGridRange = FULL_DAY_RANGE): string {
  return getGridPercent(minute - range.startMinute, range);
}

export function clipGridInterval(
  startMinute: number,
  endMinute: number,
  range: TimeGridRange = FULL_DAY_RANGE,
) {
  const start = Math.max(startMinute, range.startMinute);
  const end = Math.min(endMinute, range.endMinute);

  if (end <= start) {
    return null;
  }

  return {
    startMinute: start,
    endMinute: end,
    clippedStart: start > startMinute,
    clippedEnd: end < endMinute,
  };
}

export function getGridIntervalStyle(
  startMinute: number,
  endMinute: number,
  range: TimeGridRange = FULL_DAY_RANGE,
) {
  const interval = clipGridInterval(startMinute, endMinute, range);

  if (!interval) {
    return null;
  }

  return {
    top: getGridPosition(interval.startMinute, range),
    height: getGridPercent(interval.endMinute - interval.startMinute, range),
  };
}

interface EventColumns {
  column: number;
  columnCount: number;
  columnSpan: number;
}

export function getEventHorizontalBounds({ column, columnCount, columnSpan }: EventColumns) {
  const step = 100 / (columnCount + 1);

  return {
    left: column * step,
    width: (columnSpan + 1) * step,
  };
}

export function getEventHorizontalStyle(item: EventColumns) {
  const { left, width } = getEventHorizontalBounds(item);

  return {
    left: `${left}%`,
    width: `${width}%`,
  };
}

export function findStackOwner<T extends EventColumns & { startMinute: number; endMinute: number }>(
  items: readonly T[],
  xPercent: number,
  minute: number,
): T | null {
  let owner: T | null = null;

  for (const item of items) {
    const { left, width } = getEventHorizontalBounds(item);
    const contains =
      minute >= item.startMinute &&
      minute < item.endMinute &&
      xPercent >= left &&
      xPercent < left + width;

    if (contains && (!owner || item.column > owner.column)) {
      owner = item;
    }
  }

  return owner;
}
