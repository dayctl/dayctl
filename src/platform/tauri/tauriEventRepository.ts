import { invoke } from "@tauri-apps/api/core";

import type {
  CalendarEvent,
  CreatedSeries,
  SeriesMutationResult,
  EventRangeResult,
  RangeFailure,
  RecurringOccurrence,
  ReminderChange,
} from "../../features/events/event.types";
import { EventRangeTooLargeError } from "../../features/events/repositories/eventRepository";
import type {
  EventRepository,
  Invitation,
} from "../../features/events/repositories/eventRepository";
import { subscribeToCalendarData } from "./calendarData";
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

function reminderArguments(change?: ReminderChange) {
  return change ? { reminders: change.minutes, remindersOnly: change.remindersOnly } : {};
}

export const tauriEventRepository: EventRepository = {
  subscribe: subscribeToCalendarData,
  invitations: {
    get: (eventId) => call<Invitation | null>("get_invitation", { eventId }),
    respond: (eventId, answer) => call<Invitation>("respond_to_invitation", { eventId, ...answer }),
    withdraw: (eventId) => call<void>("withdraw_invitation_response", { eventId }),
    openMeeting: (eventId) => call<void>("open_event_meeting", { eventId }),
  },
  list: () => call<CalendarEvent[]>("list_events"),
  listRange: (range) =>
    invoke<NativeRangeResult>("list_event_range", { request: range }).then(
      toRangeResult,
      (reason: unknown) => {
        const error = toNativeIpcError(reason, "Unable to access the event database.");
        throw error.code === "INVALID_RANGE" ? new EventRangeTooLargeError(error.message) : error;
      },
    ),
  create: (input, reminders) =>
    call<CalendarEvent>("create_event", { input, reminders: reminders?.minutes }),
  createSeries: ({ event, timeZone, recurrence, reminders }) =>
    call<CreatedSeries>("create_event_series", {
      request: { ...event, allDay: event.allDay === true, timeZone, recurrence },
      reminders: reminders?.minutes,
    }),
  repeatEvent: (id, { event, timeZone, recurrence, reminders }) =>
    call<CreatedSeries>("repeat_event", {
      id,
      request: { ...event, allDay: event.allDay === true, timeZone, recurrence },
      reminders: reminders?.minutes,
    }),
  updateOccurrence: ({
    target,
    scope,
    event,
    timeZone,
    recurrence,
    discardConfirmation,
    reminders,
  }) =>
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
      ...reminderArguments(reminders),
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
  update: async (id, input, reminders) => {
    assertSingleEventId(id);
    return invoke<CalendarEvent>("update_event", {
      id,
      input,
      ...reminderArguments(reminders),
    }).catch((reason: unknown) => {
      throw toNativeIpcError(reason, "Unable to access the event database.");
    });
  },
  delete: async (id) => {
    assertSingleEventId(id);
    return call<void>("delete_event", { id });
  },
};
