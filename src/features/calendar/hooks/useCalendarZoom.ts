import { useEffect, useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";

import type { CalendarView } from "../calendar.types";
import type { CalendarZoomMode } from "../utils/calendarZoomConfig";
import { TIME_GRID_ZOOM } from "../utils/calendarZoomConfig";
import { getCalendarFocalDate } from "../utils/calendarZoomGeometry";
import { createCalendarPinchSession } from "../utils/calendarPinchSession";
import { attachCalendarPinchListeners } from "../utils/calendarPinchListeners";
import { getSemanticZoomView } from "../utils/semanticZoom";
import {
  applyTimeGridZoom,
  getTimeGridVerticalGeometryKey,
  getTimeGridZoomTarget,
} from "../utils/timeGridZoom";

export interface CalendarZoomOptions {
  rootRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  mode: CalendarZoomMode;
  view: CalendarView;
  selectedDate: Date;
  setSelectedDate: (date: Date) => void;
  setView: (view: CalendarView) => void;
  onTransitionStart: () => void;
}

export function useCalendarZoom(options: CalendarZoomOptions) {
  const optionsRef = useRef(options);
  const scaleRef = useRef<number>(TIME_GRID_ZOOM.default);

  const { rootRef, view } = options;

  useLayoutEffect(() => {
    optionsRef.current = options;
  });

  useLayoutEffect(() => {
    const root = rootRef.current;

    if (!root || view === "month") return;

    const target = getTimeGridZoomTarget(root);

    if (!target) return;

    const apply = () =>
      applyTimeGridZoom(
        target,
        scaleRef.current,
        target.scroll.getBoundingClientRect().top + target.scroll.clientHeight / 2,
      );

    apply();

    let geometry = getTimeGridVerticalGeometryKey(target);

    const observer = new ResizeObserver(() => {
      const next = getTimeGridVerticalGeometryKey(target);

      if (next === geometry) return;

      geometry = next;
      apply();
    });
    observer.observe(target.scroll);
    if (target.header) observer.observe(target.header);
    observer.observe(target.body);
    return () => observer.disconnect();
  }, [rootRef, view]);

  useEffect(() => {
    const root = rootRef.current;

    if (!root) return;

    return attachCalendarPinchListeners({
      root,

      canZoom: () => {
        const current = optionsRef.current;

        return current.enabled && (current.mode === "semantic" || current.view !== "month");
      },

      onStart: () => optionsRef.current.onTransitionStart(),

      createSession: () =>
        createCalendarPinchSession({
          root,
          mode: optionsRef.current.mode,

          onScaleChange: (_scale, preferredScale) => {
            scaleRef.current = preferredScale;
          },

          onSemanticZoom: (direction, point) => {
            const current = optionsRef.current;
            const next = getSemanticZoomView(current.view, direction);

            if (next === current.view) return;

            current.setSelectedDate(getCalendarFocalDate(root, point, current.selectedDate));

            current.setView(next);
          },
        }),
    });
  }, [rootRef]);
}
