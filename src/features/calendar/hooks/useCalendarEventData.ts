import { useState } from "react";

import { useWeekStart } from "../../../app/preferences/useWeekStart";
import { useViewerTimeZone } from "../../../shared/viewerTimeZone";
import { useCalendarEvents } from "../../events/hooks/useCalendarEvents";
import { useEventLibrary } from "../../events/hooks/useEventLibrary";
import type { CalendarEvent } from "../../events/event.types";
import type { EventRepository } from "../../events/repositories/eventRepository";
import {
  getLaterTimelineEnd,
  getRenderedWindow,
  getStartWindow,
  getTimelineWindow,
  TIMELINE_MAX_DAYS,
} from "../utils/calendarRenderedRange";
import { addDays, getDateKey } from "../../../shared/calendarDate";
import type { useCalendarNavigation } from "./useCalendarNavigation";

export function useCalendarEventData(
  repository: EventRepository,
  navigation: ReturnType<typeof useCalendarNavigation>,
  draggedEvent: CalendarEvent | null,
) {
  const { selectedDate, anchorDate, view } = navigation;
  const weekStart = useWeekStart();
  const timeZone = useViewerTimeZone();
  const [extendedEnd, setExtendedEnd] = useState<string | null>(null);
  const timelineWindow = getTimelineWindow(selectedDate, extendedEnd);
  const store = useCalendarEvents(
    repository,
    [
      getRenderedWindow(selectedDate, anchorDate, view, weekStart),
      timelineWindow,
      ...(draggedEvent && !draggedEvent.task ? [getStartWindow(draggedEvent)] : []),
    ],
    timeZone,
  );
  const library = useEventLibrary(repository, store.revision);
  const canShowLater =
    timelineWindow.endDate < getDateKey(addDays(selectedDate, TIMELINE_MAX_DAYS)) &&
    store.events.some((event) => event.occurrence);

  return {
    store,
    library,
    onShowLaterOccurrences: canShowLater
      ? () => setExtendedEnd(getLaterTimelineEnd(timelineWindow))
      : undefined,
  };
}
