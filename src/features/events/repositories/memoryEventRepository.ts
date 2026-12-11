import type { CalendarEvent } from "../event.types";
import { eventOverlapsDates } from "../utils/eventRange";
import type { EventRepository } from "./eventRepository";

export function createMemoryEventRepository(): EventRepository {
  const events = new Map<string, CalendarEvent>();

  function requireEvent(id: string) {
    if (!events.has(id)) {
      throw new Error("This event no longer exists.");
    }
  }

  function run<T>(operation: () => T): Promise<T> {
    return Promise.resolve().then(operation);
  }

  return {
    list: () => run(() => [...events.values()]),
    listRange: (range) =>
      run(() => ({
        events: [...events.values()].filter((event) => eventOverlapsDates(event, range)),
        failures: [],
      })),
    create: (input) =>
      run(() => {
        const event = {
          ...input,
          calendarId: input.calendarId ?? "local-personal",
          id: crypto.randomUUID(),
        };
        events.set(event.id, event);
        return event;
      }),
    update: (id, input) =>
      run(() => {
        requireEvent(id);
        const event = { ...input, calendarId: input.calendarId ?? events.get(id)?.calendarId, id };
        events.set(id, event);
        return event;
      }),
    delete: (id) =>
      run(() => {
        requireEvent(id);
        events.delete(id);
      }),
  };
}
