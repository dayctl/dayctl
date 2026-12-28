import type { CalendarZoomMode } from "../../../app/preferences/preferenceOptions";

export type { CalendarZoomMode };

export const DEFAULT_CALENDAR_ZOOM_MODE: CalendarZoomMode = "time-grid";

export const TIME_GRID_ZOOM = {
  min: 0.5,
  max: 2.5,
  default: 1,
  wheelSensitivity: 0.002,
} as const;

export function clampTimeGridZoom(scale: number): number {
  if (!Number.isFinite(scale)) {
    return TIME_GRID_ZOOM.default;
  }

  return Math.max(TIME_GRID_ZOOM.min, Math.min(TIME_GRID_ZOOM.max, scale));
}
