import { useMemo } from "react";
import type { useCalendarEvents } from "../../events/hooks/useCalendarEvents";

export function useVisibleCalendarEvents(
  store: ReturnType<typeof useCalendarEvents>,
  visibleCalendarIds: ReadonlySet<string>,
) {
  const events = useMemo(
    () =>
      store.events.filter((event) => visibleCalendarIds.has(event.calendarId ?? "local-personal")),
    [store.events, visibleCalendarIds],
  );
  const failures = useMemo(
    () => store.failures.filter((failure) => visibleCalendarIds.has(failure.calendarId)),
    [store.failures, visibleCalendarIds],
  );
  const visibleStore = useMemo(
    () => ({
      events,
      failures,
      refreshing: store.refreshing,
      revision: store.revision,
      loadState: store.loadState,
      subscriptionError: store.subscriptionError,
      retry: store.retry,
      createEvent: store.createEvent,
      createSeries: store.createSeries,
      repeatEvent: store.repeatEvent,
      updateOccurrence: store.updateOccurrence,
      deleteOccurrence: store.deleteOccurrence,
      updateEvent: store.updateEvent,
      deleteEvent: store.deleteEvent,
      isBusy: store.isBusy,
    }),
    [
      events,
      failures,
      store.refreshing,
      store.revision,
      store.loadState,
      store.subscriptionError,
      store.retry,
      store.createEvent,
      store.createSeries,
      store.repeatEvent,
      store.updateOccurrence,
      store.deleteOccurrence,
      store.updateEvent,
      store.deleteEvent,
      store.isBusy,
    ],
  );
  return { events, store: visibleStore };
}
