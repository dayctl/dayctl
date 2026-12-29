import { useMemo, useState } from "react";

import type { CalendarRepository } from "../../calendars/calendarRepository";
import { useCalendars } from "../../calendars/useCalendars";
import type { CalendarEvent } from "../../events/event.types";
import type { EventRepository } from "../../events/repositories/eventRepository";
import { getWritableCalendarIds } from "../../events/utils/eventPermissions";
import type { TasksController } from "../../tasks/hooks/useTasksController";
import { useCalendarEventData } from "./useCalendarEventData";
import type { useCalendarNavigation } from "./useCalendarNavigation";
import { useCalendarTaskItems } from "./useCalendarTaskItems";
import { usePermittedEvents } from "./usePermittedEvents";
import { useTimelineEvents } from "./useTimelineEvents";
import { useVisibleCalendarEvents } from "./useVisibleCalendarEvents";

export function useCalendarScreenData(
  repository: EventRepository,
  calendarRepository: CalendarRepository,
  navigation: ReturnType<typeof useCalendarNavigation>,
  tasks: TasksController,
) {
  const [draggedEvent, setDraggedEvent] = useState<CalendarEvent | null>(null);
  const data = useCalendarEventData(repository, navigation, draggedEvent);
  const { library, onShowLaterOccurrences } = data;
  const calendars = useCalendars(calendarRepository);
  const events = usePermittedEvents(data.store.events, calendars.calendars);
  const store = { ...data.store, events };
  const { events: shownEvents, store: shownStore } = useVisibleCalendarEvents(
    store,
    calendars.visibleCalendarIds,
  );
  const taskItems = useCalendarTaskItems(tasks, navigation, draggedEvent);
  const visibleEvents = useMemo(
    () => (taskItems.length > 0 ? [...shownEvents, ...taskItems] : shownEvents),
    [shownEvents, taskItems],
  );
  const visibleStore = useMemo(
    () => ({ ...shownStore, events: visibleEvents }),
    [shownStore, visibleEvents],
  );
  const writableCalendarIds = useMemo(
    () => getWritableCalendarIds(calendars.calendars),
    [calendars.calendars],
  );
  const timelineEvents = useTimelineEvents(library, shownEvents, calendars);

  return {
    store,
    library,
    onShowLaterOccurrences,
    calendars,
    taskItems,
    visibleEvents,
    visibleStore,
    writableCalendarIds,
    timelineEvents,
    setDraggedEvent,
  };
}
