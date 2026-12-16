import { useEffect } from "react";
import type { RefObject } from "react";

import type { CalendarVisibleRange } from "../utils/calendarViewport";
import { getCalendarVisibleRange } from "../utils/calendarViewport";
import { createFrameScheduler } from "../../../shared/frameScheduler";
import type { CalendarView } from "../calendar.types";

interface CalendarViewportOptions {
  rootRef: RefObject<HTMLElement | null>;
  view: CalendarView;
  setVisibleRange: (range: CalendarVisibleRange | null) => void;
}

export function useCalendarViewport({ rootRef, view, setVisibleRange }: CalendarViewportOptions) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const update = () => {
      const range = getCalendarVisibleRange(root);
      if (range) setVisibleRange(range);
    };
    const { schedule, cancel } = createFrameScheduler(update);
    root.addEventListener("calendar:viewportchange", schedule);
    root.addEventListener("calendar:pagerstructurechange", schedule);
    window.addEventListener("resize", schedule);
    const resizeObserver =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    resizeObserver?.observe(root);
    update();
    return () => {
      root.removeEventListener("calendar:viewportchange", schedule);
      root.removeEventListener("calendar:pagerstructurechange", schedule);
      window.removeEventListener("resize", schedule);
      resizeObserver?.disconnect();
      cancel();
    };
  }, [rootRef, setVisibleRange, view]);
}
