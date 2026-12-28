import { vi } from "vitest";
import type { CalendarEvent, EventRange, EventRangeResult } from "../event.types";

import type { EventRepository } from "../repositories/eventRepository";

export const ZONE = "UTC";

export function allDay(id: string, startsAt: string, endsAt: string): CalendarEvent {
  return { id, title: id, allDay: true, startsAt, endsAt };
}

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

export function repositoryOf(
  handler: (range: EventRange) => EventRangeResult | Promise<EventRangeResult>,
) {
  const listRange = vi.fn(
    (range: EventRange) => new Promise<EventRangeResult>((resolve) => resolve(handler(range))),
  );
  return { listRange } as unknown as EventRepository & { listRange: typeof listRange };
}

export const settle = () => new Promise((resolve) => setTimeout(resolve));
export const empty = { events: [], failures: [] };
