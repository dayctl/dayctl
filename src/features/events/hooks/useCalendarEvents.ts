import { useCallback, useEffect, useRef, useState } from "react";

import type {
  CalendarEvent,
  CreateEventInput,
  EventDateWindow,
  ReminderChange,
  UpdateEventInput,
} from "../event.types";
import type { EventRepository } from "../repositories/eventRepository";

import { assertSingleEventId } from "../utils/occurrence";
import { validateEvent } from "../utils/eventValidation";
import { applicationOperationLock } from "../../../shared/applicationOperationLock";
import { useSeriesMutations } from "./useSeriesMutations";
import { useEventRanges } from "./useEventRanges";

type LoadState =
  { status: "loading" } | { status: "ready" } | { status: "failed"; message: string };

export function useCalendarEvents(
  repository: EventRepository,
  windows: readonly EventDateWindow[],
  timeZone: string,
) {
  const [subscribed, setSubscribed] = useState(!repository.subscribe);
  const ranges = useEventRanges(repository, windows, timeZone, subscribed);
  const { store: rangeStore } = ranges;
  const [subscriptionError, setSubscriptionError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pendingOperations = useRef(0);

  const isBusy = useCallback(() => pendingOperations.current > 0, []);

  const enqueue = useCallback(<T>(operation: () => Promise<T>): Promise<T> => {
    pendingOperations.current += 1;
    const previous = queue.current;

    const result = applicationOperationLock
      .run(() => previous.then(operation))
      .finally(() => {
        pendingOperations.current -= 1;
      });

    queue.current = result.catch(() => undefined);

    return result;
  }, []);

  const refresh = useCallback(() => {
    setRevision((current) => current + 1);
    rangeStore.invalidate();
  }, [rangeStore]);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;

    if (repository.subscribe) {
      void repository
        .subscribe(() => {
          if (active) refresh();
        })
        .then((cleanup) => {
          if (active) {
            unlisten = cleanup;
            setSubscriptionError(null);
            setSubscribed(true);
          } else cleanup();
        })
        .catch(() => {
          if (active) {
            setSubscriptionError("Live calendar refresh is unavailable.");
            setSubscribed(true);
          }
        });
    }

    return () => {
      active = false;
      unlisten?.();
    };
  }, [refresh, repository]);

  const retry = useCallback(() => {
    if (subscriptionError) refresh();
    rangeStore.retry();
  }, [rangeStore, refresh, subscriptionError]);

  const saved = useCallback(
    (event: CalendarEvent) => {
      setRevision((current) => current + 1);
      rangeStore.upsert(event);
    },
    [rangeStore],
  );

  const createEvent = useCallback(
    (input: CreateEventInput, reminders?: ReminderChange) =>
      enqueue(async () => {
        const created = await repository.create(validateEvent(input), reminders);
        saved(created);
        return created;
      }),
    [enqueue, repository, saved],
  );

  const updateEvent = useCallback(
    (id: string, input: UpdateEventInput, reminders?: ReminderChange) =>
      enqueue(async () => {
        assertSingleEventId(id);
        const current = ranges.events.find((event) => event.id === id);
        const checked = validateEvent(input, {
          untitledAllowed: true,
          instantAllowed: current !== undefined && current.startsAt === current.endsAt,
          previous: input,
        });
        const updated = await repository.update(id, checked, reminders);
        saved(updated);
        return updated;
      }),
    [enqueue, ranges.events, repository, saved],
  );

  const series = useSeriesMutations(repository, enqueue, refresh);

  const deleteEvent = useCallback(
    (id: string) =>
      enqueue(async () => {
        assertSingleEventId(id);
        await repository.delete(id);
        setRevision((current) => current + 1);
        rangeStore.remove(id);
      }),
    [enqueue, repository, rangeStore],
  );

  const loadState: LoadState = ranges.error
    ? { status: "failed", message: ranges.error }
    : ranges.loading
      ? { status: "loading" }
      : { status: "ready" };

  return {
    events: ranges.events,
    failures: ranges.failures,
    refreshing: ranges.refreshing,
    revision,
    loadState,
    subscriptionError,
    retry,
    createEvent,
    ...series,
    updateEvent,
    deleteEvent,
    isBusy,
  };
}
