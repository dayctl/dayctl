import type { Calendar } from "../../calendars/calendar.types";
import type { CalendarEvent } from "../event.types";
import type { EventEditorSession } from "../eventEditor.types";
import type { EventOverlayState } from "../eventOverlay.types";
import { occurrenceOf } from "./occurrenceUpdate";
import { draftToForm, eventToForm } from "./eventForm";
import { getDefaultReminders } from "./eventReminders";
import type { ReminderDefaults } from "./eventReminders";

export function initialEditorValues(
  state: EventOverlayState,
  events: readonly CalendarEvent[],
  calendars: readonly Calendar[],
  reminderDefaults: ReminderDefaults,
) {
  if (state.mode === "create") {
    const defaultCalendarId =
      calendars.find(
        (calendar) => calendar.isDefault && ["owner", "writer"].includes(calendar.accessLevel),
      )?.id ?? "local-personal";

    return {
      ...draftToForm(state.draft),
      calendarId: state.draft.calendarId ?? defaultCalendarId,
      reminders:
        state.draft.reminders ?? getDefaultReminders(reminderDefaults, state.draft.allDay ?? false),
    };
  }

  const event = state.mode === "edit" && events.find((item) => item.id === state.eventId);

  return event ? eventToForm(event) : null;
}

export function createEditorSession(
  state: EventOverlayState,
  events: readonly CalendarEvent[],
  calendars: readonly Calendar[],
  reminderDefaults: ReminderDefaults,
): EventEditorSession {
  const values = initialEditorValues(state, events, calendars, reminderDefaults);

  return {
    source: state,
    eventId: state.mode === "edit" ? state.eventId : null,
    seriesId: null,
    occurrence: occurrenceOf(state, events),
    scopeChoice: null,
    confirmation: null,
    values,
    baseline: values,
    error: "",
    saving: false,
  };
}
