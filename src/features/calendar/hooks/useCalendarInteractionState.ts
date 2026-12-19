import { useEffect, useMemo } from "react";

import { getDateKey } from "../../../shared/calendarDate";
import type { CalendarEvent } from "../../events/event.types";
import type { useCalendarNavigation } from "./useCalendarNavigation";
import { useCalendarCursor } from "./useCalendarCursor";
import { useEventFocus } from "./useEventFocus";
import { getVisualSelection, useVisualSelection } from "./useVisualSelection";

interface CalendarInteractionStateOptions {
  navigation: ReturnType<typeof useCalendarNavigation>;
  events: readonly CalendarEvent[];
  editing: boolean;
  manipulating: boolean;
  vimEnabled: boolean;
  fullDay: boolean;
  startHour: number;
  endHour: number;
  onExpandVisibleHours: () => void;
}

export function useCalendarInteractionState({
  navigation,
  events,
  editing,
  manipulating,
  vimEnabled,
  fullDay,
  startHour,
  endHour,
  onExpandVisibleHours,
}: CalendarInteractionStateOptions) {
  const { selectedDate, view, selectVisibleDate } = navigation;
  const visual = useVisualSelection(view, editing || manipulating || !vimEnabled);
  const cursor = useCalendarCursor({
    selectedDate,
    view,
    lineWise: visual.mode === "visualLine",
    selectVisibleDate,
  });
  const dateKey = getDateKey(selectedDate);
  const cursorPoint = useMemo(
    () => ({ date: dateKey, minute: cursor.minute }),
    [dateKey, cursor.minute],
  );
  const focus = useEventFocus({
    events,
    onReveal: (target) => {
      if (!fullDay && (target.minute < startHour * 60 || target.minute >= endHour * 60)) {
        onExpandVisibleHours();
      }

      selectVisibleDate(target.date);
      cursor.setMinute(target.minute);
    },
  });
  const selection = useMemo(
    () => getVisualSelection(visual.active, view, cursorPoint),
    [visual.active, view, cursorPoint],
  );

  useEffect(() => {
    window.addEventListener("pointerdown", visual.clear, true);

    return () => window.removeEventListener("pointerdown", visual.clear, true);
  }, [visual.clear]);

  return { cursor, cursorPoint, focus, selection, visual };
}
