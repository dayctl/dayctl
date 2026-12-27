import type { CalendarEvent } from "../event.types";
import { eventOverlapsDates } from "../utils/eventRange";
import type { EventRepository } from "./eventRepository";
import { previewOccurrences } from "./memorySeries";
import { removePreviewOccurrence, updatePreviewOccurrence } from "./memorySeriesMutations";
import type { MemorySeries } from "./memorySeries";

export function createMemoryEventRepository(): EventRepository {
  const events = new Map<string, CalendarEvent>();
  const series = new Map<string, MemorySeries>();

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
        events: [
          ...[...events.values()].filter((event) => eventOverlapsDates(event, range)),
          ...[...series.values()].flatMap((item) => previewOccurrences(item, range)),
        ],
        failures: [],
      })),
    createSeries: (input) =>
      run(() => {
        const created = { id: crypto.randomUUID(), input, revision: 1, exceptions: new Map() };
        series.set(created.id, created);
        return { seriesId: created.id, calendarId: input.event.calendarId };
      }),
    create: (input, reminders) =>
      run(() => {
        const event = {
          ...input,
          calendarId: input.calendarId ?? "local-personal",
          id: crypto.randomUUID(),
          reminders: reminders?.minutes,
        };
        events.set(event.id, event);
        return event;
      }),
    updateOccurrence: (input) => run(() => updatePreviewOccurrence(series, input)),
    deleteOccurrence: (input) => run(() => removePreviewOccurrence(series, input)),
    update: (id, input, reminders) =>
      run(() => {
        requireEvent(id);
        const event = {
          ...input,
          calendarId: input.calendarId ?? events.get(id)?.calendarId,
          id,
          reminders: reminders?.minutes ?? events.get(id)?.reminders,
        };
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
