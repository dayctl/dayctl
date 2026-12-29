import { useEffect, useMemo } from "react";

import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import { useWeekStart } from "../../../app/preferences/useWeekStart";
import { useViewerTimeZone } from "../../../shared/viewerTimeZone";
import type { CalendarEvent } from "../../events/event.types";
import { parseTaskItemId } from "../../events/utils/taskItem";
import type { TasksController } from "../../tasks/hooks/useTasksController";
import { getTaskCalendarItems } from "../../tasks/utils/taskCalendarItems";
import { getRenderedWindow } from "../utils/calendarRenderedRange";
import type { useCalendarNavigation } from "./useCalendarNavigation";

export function useCalendarTaskItems(
  { store, snapshot, index }: TasksController,
  { selectedDate, anchorDate, view }: ReturnType<typeof useCalendarNavigation>,
  dragged: CalendarEvent | null,
): CalendarEvent[] {
  const { showTaskBlocks, showTaskDueDates } = usePreferences().preferences;
  const weekStart = useWeekStart();
  const timeZone = useViewerTimeZone();
  const { startDate, endDate } = getRenderedWindow(selectedDate, anchorDate, view, weekStart);
  const ready = snapshot.status === "ready";

  useEffect(() => {
    if (ready && showTaskBlocks) void store.loadRange({ startDate, endDate, timeZone });
  }, [store, ready, showTaskBlocks, startDate, endDate, timeZone]);

  const items = useMemo(
    () =>
      getTaskCalendarItems(index, {
        startDate,
        endDate,
        blocks: showTaskBlocks,
        dueDates: showTaskDueDates,
      }),
    [index, startDate, endDate, showTaskBlocks, showTaskDueDates],
  );

  return useMemo(
    () =>
      dragged?.task &&
      parseTaskItemId(dragged.id)?.kind !== "new" &&
      !items.some((item) => item.id === dragged.id)
        ? [...items, dragged]
        : items,
    [items, dragged],
  );
}
