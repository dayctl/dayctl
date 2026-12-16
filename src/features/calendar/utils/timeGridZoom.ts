import { HOUR_HEIGHT } from "./timeGridConfig";
import { clampTimeGridZoom, TIME_GRID_ZOOM } from "./calendarZoomConfig";

export interface TimeGridZoomTarget {
  grid: HTMLElement;
  scroll: HTMLElement;
  body: HTMLElement;
  header: HTMLElement | null;
}

export function getTimeGridZoomTarget(root: HTMLElement): TimeGridZoomTarget | null {
  const grid = root.querySelector<HTMLElement>(".time-grid");

  if (!grid) return null;

  const scroll = grid.querySelector<HTMLElement>(".time-grid__scroll");
  const body = grid.querySelector<HTMLElement>(".time-grid__body");
  const header = grid.querySelector<HTMLElement>(".time-grid__header");

  if (!scroll || !body) return null;

  return { grid, scroll, body, header };
}

export function readTimeGridZoom(grid: HTMLElement): number {
  const value = Number.parseFloat(getComputedStyle(grid).getPropertyValue("--time-grid-zoom"));

  return Number.isFinite(value) ? clampTimeGridZoom(value) : TIME_GRID_ZOOM.default;
}

export function getTimeGridHourHeight(grid: HTMLElement): number {
  return HOUR_HEIGHT * readTimeGridZoom(grid);
}

export function applyTimeGridZoom(
  target: TimeGridZoomTarget,
  nextScale: number,
  clientY: number,
): number {
  const { grid, scroll, body, header } = target;

  const previous = readTimeGridZoom(grid);
  const next = Math.max(getTimeGridMinimumZoom(target), clampTimeGridZoom(nextScale));

  if (previous === next) return next;

  const scrollBounds = scroll.getBoundingClientRect();
  const headerBottom = header?.getBoundingClientRect().bottom ?? scrollBounds.top;

  const anchorY = Math.max(headerBottom, Math.min(scrollBounds.bottom, clientY));

  const previousBodyTop = body.getBoundingClientRect().top;

  const anchorOffset = Math.max(0, anchorY - previousBodyTop);

  const anchorHours = anchorOffset / (HOUR_HEIGHT * previous);

  scroll.style.setProperty("overflow-anchor", "none");
  grid.style.setProperty("--time-grid-zoom", String(next));
  scroll.scrollTop += anchorHours * HOUR_HEIGHT * (next - previous);

  return next;
}

export function getTimeGridMinimumZoom(target: TimeGridZoomTarget): number {
  const day = target.body.querySelector<HTMLElement>(".time-grid__day");
  const visibleHours = day?.querySelectorAll(".time-grid__slot").length ?? 0;
  const baseHeight = visibleHours * HOUR_HEIGHT;

  if (!Number.isFinite(baseHeight) || baseHeight <= 0) {
    return TIME_GRID_ZOOM.min;
  }

  const headerHeight = target.header?.offsetHeight ?? 0;

  const content = target.scroll.querySelector<HTMLElement>(".time-grid__content");

  const paddingBottom = content
    ? Number.parseFloat(getComputedStyle(content).paddingBottom) || 0
    : 0;

  const availableHeight = Math.max(0, target.scroll.clientHeight - headerHeight - paddingBottom);

  const fitScale = availableHeight / baseHeight;

  return Math.max(TIME_GRID_ZOOM.min, Math.min(TIME_GRID_ZOOM.max, fitScale));
}

export function getTimeGridVerticalGeometryKey(target: TimeGridZoomTarget): string {
  return `${target.scroll.clientHeight}|${target.header?.offsetHeight ?? 0}|${target.body.offsetHeight}`;
}
