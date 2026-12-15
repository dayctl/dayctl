import { useEffect } from "react";
import type { RefObject } from "react";

import type { CalendarVisibleRange } from "../utils/calendarViewport";
import { getCalendarVisibleRange } from "../utils/calendarViewport";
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
    let frame = 0;
    const update = () => {
      const range = getCalendarVisibleRange(root);
      if (range) setVisibleRange(range);
    };
    const schedule = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = 0;
        update();
      });
    };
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
      if (frame) cancelAnimationFrame(frame);
    };
  }, [rootRef, setVisibleRange, view]);
}
