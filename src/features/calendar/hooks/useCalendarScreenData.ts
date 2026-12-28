import { useMemo, useState } from "react";

import type { CalendarRepository } from "../../calendars/calendarRepository";
import { useCalendars } from "../../calendars/useCalendars";
import type { CalendarEvent } from "../../events/event.types";
import type { EventRepository } from "../../events/repositories/eventRepository";
import { getWritableCalendarIds } from "../../events/utils/eventPermissions";
import { useCalendarEventData } from "./useCalendarEventData";
import type { useCalendarNavigation } from "./useCalendarNavigation";
import { usePermittedEvents } from "./usePermittedEvents";
import { useTimelineEvents } from "./useTimelineEvents";
import { useVisibleCalendarEvents } from "./useVisibleCalendarEvents";

export function useCalendarScreenData(
  repository: EventRepository,
  calendarRepository: CalendarRepository,
  navigation: ReturnType<typeof useCalendarNavigation>,
) {
  const [draggedEvent, setDraggedEvent] = useState<CalendarEvent | null>(null);
  const data = useCalendarEventData(repository, navigation, draggedEvent);
  const { library, onShowLaterOccurrences } = data;
  const calendars = useCalendars(calendarRepository);
  const events = usePermittedEvents(data.store.events, calendars.calendars);
  const store = { ...data.store, events };
  const { events: visibleEvents, store: visibleStore } = useVisibleCalendarEvents(
    store,
    calendars.visibleCalendarIds,
  );
  const writableCalendarIds = useMemo(
    () => getWritableCalendarIds(calendars.calendars),
    [calendars.calendars],
  );
  const timelineEvents = useTimelineEvents(library, visibleEvents, calendars);

  return {
    store,
    library,
    onShowLaterOccurrences,
    calendars,
    visibleEvents,
    visibleStore,
    writableCalendarIds,
    timelineEvents,
    setDraggedEvent,
  };
}
