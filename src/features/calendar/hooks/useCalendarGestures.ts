import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import { LONG_PRESS_MS } from "../utils/calendarGestureConfig";
import { useWeekStart } from "../../../app/preferences/useWeekStart";
import type { CalendarGestureHandlers } from "../utils/calendarGesture.types";
import { attachCalendarGestures } from "../utils/attachCalendarGestures";

export type { CalendarGestureHandlers as GestureHandlers } from "../utils/calendarGesture.types";
export { LONG_PRESS_MS };

export function useCalendarGestures(
  ref: RefObject<HTMLElement | null>,
  handlers: CalendarGestureHandlers,
  alignmentRevision = 0,
) {
  const weekStart = useWeekStart();
  const handlersRef = useRef(handlers);
  const alignmentRef = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    handlersRef.current = handlers;
  });

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;

    const gestures = attachCalendarGestures(root, handlersRef);
    alignmentRef.current = gestures.align;

    return () => {
      alignmentRef.current = null;
      gestures.dispose();
    };
  }, [ref]);

  useLayoutEffect(() => {
    alignmentRef.current?.();
  }, [alignmentRevision, weekStart]);
}
