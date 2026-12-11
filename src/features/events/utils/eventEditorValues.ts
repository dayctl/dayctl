import type { Calendar } from "../../calendars/calendar.types";
import type { CalendarEvent } from "../event.types";
import type { EventOverlayState } from "../eventOverlay.types";
import { draftToForm, eventToForm } from "./eventForm";

export function initialEditorValues(
  state: EventOverlayState,
  events: readonly CalendarEvent[],
  calendars: readonly Calendar[],
) {
  if (state.mode === "create") {
    return {
      ...draftToForm(state.draft),
      calendarId:
        calendars.find(
          (calendar) => calendar.isDefault && ["owner", "writer"].includes(calendar.accessLevel),
        )?.id ?? "local-personal",
    };
  }

  const event = state.mode === "edit" && events.find((item) => item.id === state.eventId);

  return event ? eventToForm(event) : null;
}
