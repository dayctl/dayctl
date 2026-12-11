import { useMemo } from "react";

import type { CalendarEvent } from "../../events/event.types";
import type { useEventLibrary } from "../../events/hooks/useEventLibrary";

export function useTimelineEvents(
  library: ReturnType<typeof useEventLibrary>,
  rangeEvents: readonly CalendarEvent[],
  visibleCalendarIds: ReadonlySet<string>,
) {
  return useMemo(() => {
    if (!library.loaded) return rangeEvents;
    const loaded = new Map(rangeEvents.map((event) => [event.id, event]));
    const stored = library.events
      .filter((event) => visibleCalendarIds.has(event.calendarId ?? "local-personal"))
      .map((event) => loaded.get(event.id) ?? event);
    const known = new Set(stored.map((event) => event.id));

    return [...stored, ...rangeEvents.filter((event) => !known.has(event.id))];
  }, [library.loaded, library.events, rangeEvents, visibleCalendarIds]);
}
