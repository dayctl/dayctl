import { useCalendarZoom } from "./useCalendarZoom";
import type { CalendarZoomOptions } from "./useCalendarZoom";

type CalendarSemanticZoomOptions = Omit<CalendarZoomOptions, "mode">;

export function useCalendarSemanticZoom(options: CalendarSemanticZoomOptions) {
  useCalendarZoom({
    ...options,
    mode: "semantic",
  });
}
