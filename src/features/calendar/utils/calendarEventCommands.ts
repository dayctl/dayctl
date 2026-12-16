import type { CommandRegistry } from "../../../app/commands/command.types";
import { getDateKey } from "../../../shared/calendarDate";
import type { CalendarEvent } from "../../events/event.types";
import type { EventDraft } from "../../events/eventOverlay.types";
import type { EventOverlayController } from "../../events/hooks/useEventOverlay";
import { createEventDraft } from "../../events/utils/eventForm";
import { isRecurringOccurrence } from "../../events/utils/occurrence";
import type { EventFocusController } from "../hooks/useEventFocus";
import type { useEventReschedule } from "../hooks/useEventReschedule";
import { DEFAULT_CALENDAR_ID } from "../../calendars/calendarColor";

interface EventCommandContext {
  overlay: EventOverlayController;
  selectedEvent: CalendarEvent | null;
  writableCalendarIds: ReadonlySet<string>;
  selectedDate: Date;
  minute: number;
  duration: number;
  pastedDraft: EventDraft | null;
  busy: boolean;
  copy: (event: CalendarEvent) => void;
  reschedule: ReturnType<typeof useEventReschedule>;
  focus: EventFocusController;
  openEventHints: () => boolean;
  eventHintsEnabled: boolean;
  eventAnchor?: Parameters<EventOverlayController["show"]>[1];
}

function getAnchor(event: CalendarEvent) {
  return {
    source: "calendar" as const,
    date: getDateKey(new Date(event.allDay ? `${event.startsAt}T00:00` : event.startsAt)),
  };
}

export function createEventCommands({
  overlay,
  selectedEvent,
  writableCalendarIds,
  selectedDate,
  minute,
  duration,
  pastedDraft,
  busy,
  copy,
  reschedule,
  focus,
  openEventHints,
  eventHintsEnabled,
  eventAnchor,
}: EventCommandContext): CommandRegistry {
  const { state } = overlay;
  const actionable =
    !busy &&
    ((state.mode === "details" && !state.deleteConfirmation) ||
      (state.mode === "closed" && selectedEvent !== null));
  const selectedEventWritable =
    selectedEvent !== null &&
    writableCalendarIds.has(selectedEvent.calendarId ?? DEFAULT_CALENDAR_ID);
  const createAtCursor = () => overlay.create(createEventDraft(selectedDate, minute, duration));
  const anchorFor = (event: CalendarEvent) => eventAnchor ?? getAnchor(event);

  return {
    "event.create": { label: "New event", enabled: !busy, execute: createAtCursor },
    "event.open": {
      label: "Open the selected event or create at the cursor",
      enabled: !busy,
      execute: () =>
        selectedEvent ? overlay.show(selectedEvent.id, anchorFor(selectedEvent)) : createAtCursor(),
    },
    "event.edit": {
      label: "Edit selected event",
      enabled: actionable && selectedEventWritable && !selectedEvent.readOnly,
      execute: () =>
        state.mode === "details"
          ? overlay.edit()
          : selectedEvent && overlay.show(selectedEvent.id, anchorFor(selectedEvent), "edit"),
    },
    "event.delete": {
      label: "Request deletion of selected event",
      enabled: actionable && selectedEventWritable,
      execute: () =>
        state.mode === "details"
          ? overlay.requestDelete()
          : selectedEvent && overlay.confirmDelete(selectedEvent.id, anchorFor(selectedEvent)),
    },
    "event.copy": {
      label: "Copy selected event",
      enabled: selectedEvent !== null && !isRecurringOccurrence(selectedEvent) && !busy,
      execute: () => selectedEvent && copy(selectedEvent),
    },
    "event.paste": {
      label: "Paste event at the cursor",
      enabled: pastedDraft !== null && !busy,
      execute: () => pastedDraft && overlay.create(pastedDraft),
    },
    "event.undo": {
      label: "Undo the last reschedule",
      enabled: Boolean(reschedule.notice?.undo) && !reschedule.pending,
      execute: () => void reschedule.undo(),
    },
    "event.focus": {
      label: "Find event",
      enabled: eventHintsEnabled && focus.hasEvents,
      execute: () => {
        openEventHints();
      },
    },
    "event.next": { label: "Next event", enabled: focus.scope, execute: focus.next },
    "event.previous": { label: "Previous event", enabled: focus.scope, execute: focus.previous },
  };
}
