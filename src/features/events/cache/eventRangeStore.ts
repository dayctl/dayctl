import type { CalendarEvent, RangeFailure } from "../event.types";
import { EventRangeTooLargeError } from "../repositories/eventRepository";
import type { EventRepository } from "../repositories/eventRepository";
import { errorMessage } from "../utils/errorMessage";
import { eventOverlapsDates } from "../utils/eventRange";
import {
  createEventRangeCache,
  groupRuns,
  monthWindow,
  nextMonth,
  previousMonth,
} from "./eventRangeCache";

export const CACHE_MONTHS = 36;

export interface EventRangeView {
  events: CalendarEvent[];
  failures: RangeFailure[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
}

function reconcileEvents(events: CalendarEvent[], previous: CalendarEvent[]) {
  if (!previous.length) return events;
  const previousById = new Map(previous.map((event) => [event.id, event]));
  const reconciled = events.map((event) => {
    const candidate = previousById.get(event.id);
    return candidate && JSON.stringify(candidate) === JSON.stringify(event) ? candidate : event;
  });

  return reconciled.length === previous.length &&
    reconciled.every((event, index) => event === previous[index])
    ? previous
    : reconciled;
}

export function createEventRangeStore(capacity = CACHE_MONTHS) {
  const cache = createEventRangeCache(capacity);
  const listeners = new Set<() => void>();
  const requests = new Map<string, number>();
  const failed = new Set<string>();
  let generation = 0;
  let nextRequest = 0;
  let version = 0;
  let zone: string | null = null;
  let requiredKey = "";
  let error: string | null = null;
  let settled: { events: CalendarEvent[]; failures: RangeFailure[] } | null = null;
  let settledKey = "";
  let settledVersion = -1;

  function changed() {
    version += 1;
    listeners.forEach((listener) => listener());
  }

  function supersede() {
    generation += 1;
    requests.clear();
  }

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getVersion: () => version,
    ensure(
      repository: EventRepository,
      required: readonly string[],
      timeZone: string,
      prefetch = required,
    ) {
      if (zone !== timeZone) {
        zone = timeZone;
        supersede();
        cache.clear();
        failed.clear();
      }

      const key = required.join(",");

      if (key !== requiredKey) {
        requiredKey = key;
        failed.clear();
        error = null;
      }

      const needs = (month: string) => {
        const chunk = cache.peek(month);
        return (!chunk || chunk.stale) && !requests.has(month) && !failed.has(month);
      };
      const missing = required.filter(needs);
      const idle = required.every((month) => {
        const chunk = cache.peek(month);
        return chunk && !chunk.stale;
      });
      const targets =
        missing.length > 0
          ? missing
          : idle
            ? [
                previousMonth(prefetch[0] ?? required[0]),
                nextMonth(prefetch[prefetch.length - 1] ?? required[required.length - 1]),
              ].filter(needs)
            : [];

      const fetchRun = (run: string[], requested: number) => {
        const id = (nextRequest += 1);
        const first = monthWindow(run[0]);
        const last = monthWindow(run[run.length - 1]);
        const visible = run.some((month) => required.includes(month));
        const valid = () => requested === generation && zone === timeZone;

        run.forEach((month) => requests.set(month, id));
        void repository
          .listRange({ startDate: first.startDate, endDate: last.endDate, timeZone })
          .then((result) => {
            if (!valid()) return;
            for (const month of run) {
              const window = monthWindow(month);
              cache.put(month, {
                events: result.events.filter((event) => eventOverlapsDates(event, window)),
                failures: result.failures,
                stale: false,
              });
            }
            error = null;
          })
          .catch((reason: unknown) => {
            if (!valid()) return;
            if (reason instanceof EventRangeTooLargeError && run.length > 1) {
              const half = Math.ceil(run.length / 2);
              fetchRun(run.slice(0, half), requested);
              fetchRun(run.slice(half), requested);
              return;
            }
            run.forEach((month) => failed.add(month));
            if (visible) error = errorMessage(reason, "Unable to load events.");
          })
          .finally(() => {
            for (const month of run) {
              if (requests.get(month) === id) requests.delete(month);
            }
            if (visible || !valid()) changed();
          });
      };

      for (const run of groupRuns(targets)) fetchRun(run, generation);
    },
    view(required: readonly string[]): EventRangeView {
      const complete = required.every((month) => cache.peek(month));
      const key = required.join(",");

      if (complete && (settledKey !== key || settledVersion !== version)) {
        const collected = cache.collect(required);
        settled = {
          ...collected,
          events: reconcileEvents(collected.events, settled?.events ?? []),
        };
        settledKey = key;
        settledVersion = version;
      }

      const events = complete ? settled! : (settled ?? cache.collect(required));

      return {
        ...events,
        loading: !complete && settled === null && error === null,
        refreshing:
          error === null &&
          required.some((month) => {
            const chunk = cache.peek(month);
            return !chunk || chunk.stale;
          }),
        error,
      };
    },
    invalidate() {
      supersede();
      failed.clear();
      cache.markStale();
      changed();
    },
    upsert(event: CalendarEvent) {
      supersede();
      cache.upsert(event);
      changed();
    },
    remove(id: string) {
      supersede();
      cache.remove(id);
      changed();
    },
    retry() {
      failed.clear();
      error = null;
      changed();
    },
    months: () => cache.keys(),
  };
}

export type EventRangeStore = ReturnType<typeof createEventRangeStore>;
