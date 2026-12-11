import { useWeekStart } from "../../../app/preferences/useWeekStart";
import { useViewerTimeZone } from "../../../shared/viewerTimeZone";
import { useCalendarEvents } from "../../events/hooks/useCalendarEvents";
import { useEventLibrary } from "../../events/hooks/useEventLibrary";
import type { EventRepository } from "../../events/repositories/eventRepository";
import { getRenderedWindow } from "../utils/calendarRenderedRange";
import type { useCalendarNavigation } from "./useCalendarNavigation";

export function useCalendarEventData(
  repository: EventRepository,
  navigation: ReturnType<typeof useCalendarNavigation>,
) {
  const { selectedDate, anchorDate, view } = navigation;
  const weekStart = useWeekStart();
  const timeZone = useViewerTimeZone();
  const store = useCalendarEvents(
    repository,
    [getRenderedWindow(selectedDate, anchorDate, view, weekStart)],
    timeZone,
  );
  const library = useEventLibrary(repository, store.revision);

  return { store, library };
}
