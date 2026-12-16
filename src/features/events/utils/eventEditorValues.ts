import type { Calendar } from "../../calendars/calendar.types";
import type { CalendarEvent } from "../event.types";
import type { EventEditorSession } from "../eventEditor.types";
import type { EventOverlayState } from "../eventOverlay.types";
import { occurrenceOf } from "./occurrenceUpdate";
import { draftToForm, eventToForm } from "./eventForm";

export function initialEditorValues(
  state: EventOverlayState,
  events: readonly CalendarEvent[],
  calendars: readonly Calendar[],
) {
  if (state.mode === "create") {
    const defaultCalendarId =
      calendars.find(
        (calendar) => calendar.isDefault && ["owner", "writer"].includes(calendar.accessLevel),
      )?.id ?? "local-personal";

    return {
      ...draftToForm(state.draft),
      calendarId: state.draft.calendarId ?? defaultCalendarId,
    };
  }

  const event = state.mode === "edit" && events.find((item) => item.id === state.eventId);

  return event ? eventToForm(event) : null;
}

export function createEditorSession(
  state: EventOverlayState,
  events: readonly CalendarEvent[],
  calendars: readonly Calendar[],
): EventEditorSession {
  const values = initialEditorValues(state, events, calendars);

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
