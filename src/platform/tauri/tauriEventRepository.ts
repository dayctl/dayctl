import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

import type {
  CalendarEvent,
  CreatedSeries,
  SeriesMutationResult,
  EventRangeResult,
  RangeFailure,
  RecurringOccurrence,
} from "../../features/events/event.types";
import { EventRangeTooLargeError } from "../../features/events/repositories/eventRepository";
import type { EventRepository } from "../../features/events/repositories/eventRepository";
import { toNativeIpcError } from "./nativeIpcError";
import { assertSingleEventId } from "../../features/events/utils/occurrence";

interface NativeRangeItem {
  event: CalendarEvent;
  occurrence?: RecurringOccurrence & { id: string };
}

interface NativeRangeResult {
  items: NativeRangeItem[];
  failed: {
    seriesId: string;
    calendarId: string;
    error: { kind: RangeFailure["kind"]; message: string };
  }[];
}

function toError(error: unknown): never {
  throw new Error(
    typeof error === "object" && error !== null && "message" in error
      ? String(error.message)
      : "Unable to access the event database.",
  );
}

function rejectWithCode(reason: unknown): never {
  throw toNativeIpcError(reason, "Unable to change the repeating event.");
}

function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  return invoke<T>(command, args).catch(toError);
}

function toRangeResult({ items, failed }: NativeRangeResult): EventRangeResult {
  return {
    events: items.map(({ event, occurrence }) =>
      occurrence
        ? {
            ...event,
            id: occurrence.id,
            occurrence: {
              seriesId: occurrence.seriesId,
              originalStart: occurrence.originalStart,
              revision: occurrence.revision,
              modified: occurrence.modified,
              recurrence: occurrence.recurrence,
              pending: occurrence.pending,
              seriesOnly: occurrence.seriesOnly,
            },
          }
        : event,
    ),
    failures: failed.map(({ seriesId, calendarId, error }) => ({
      seriesId,
      calendarId,
      ...error,
    })),
  };
}

export const tauriEventRepository: EventRepository = {
  subscribe: (onChange) => listen<void>("dayctl://calendar-data-changed", () => onChange()),
  list: () => call<CalendarEvent[]>("list_events"),
  listRange: (range) =>
    invoke<NativeRangeResult>("list_event_range", { request: range }).then(
      toRangeResult,
      (reason: unknown) => {
        const error = toNativeIpcError(reason, "Unable to access the event database.");
        throw error.code === "INVALID_RANGE" ? new EventRangeTooLargeError(error.message) : error;
      },
    ),
  create: (input) => call<CalendarEvent>("create_event", { input }),
  createSeries: ({ event, timeZone, recurrence }) =>
    call<CreatedSeries>("create_event_series", {
      request: { ...event, allDay: event.allDay === true, timeZone, recurrence },
    }),
  repeatEvent: (id, { event, timeZone, recurrence }) =>
    call<CreatedSeries>("repeat_event", {
      id,
      request: { ...event, allDay: event.allDay === true, timeZone, recurrence },
    }),
  updateOccurrence: ({ target, scope, event, timeZone, recurrence, discardConfirmation }) =>
    invoke<SeriesMutationResult>("update_recurring_event", {
      request: {
        seriesId: target.seriesId,
        originalStart: target.originalStart,
        expectedRevision: target.revision,
        scope,
        event: {
          title: event.title,
          location: event.location,
          description: event.description,
          allDay: event.allDay === true,
          startsAt: event.startsAt,
          endsAt: event.endsAt,
        },
        timeZone,
        recurrence,
        discardConfirmation,
      },
    }).catch(rejectWithCode),
  deleteOccurrence: ({ target, scope }) =>
    invoke<SeriesMutationResult>("delete_recurring_event", {
      request: {
        seriesId: target.seriesId,
        originalStart: target.originalStart,
        expectedRevision: target.revision,
        scope,
      },
    }).catch(rejectWithCode),
  update: async (id, input) => {
    assertSingleEventId(id);
    return invoke<CalendarEvent>("update_event", { id, input }).catch((reason: unknown) => {
      throw toNativeIpcError(reason, "Unable to access the event database.");
    });
  },
  delete: async (id) => {
    assertSingleEventId(id);
    return call<void>("delete_event", { id });
  },
};
