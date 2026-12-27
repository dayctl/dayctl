import type { ArgumentResult, CommandRegistry } from "../../../app/commands/command.types";
import { getDateKey } from "../../../shared/calendarDate";
import type { CalendarEvent } from "../../events/event.types";
import type { EventDraft } from "../../events/eventOverlay.types";
import type { EventOverlayController } from "../../events/hooks/useEventOverlay";
import { createEventDraft } from "../../events/utils/eventForm";
import { isRecurringOccurrence } from "../../events/utils/occurrence";
import type { EventFocusController } from "../hooks/useEventFocus";
import type { useEventReschedule } from "../hooks/useEventReschedule";
import { DEFAULT_CALENDAR_ID } from "../../calendars/calendarColor";
import type { Calendar } from "../../calendars/calendar.types";
import { canMoveEventBetween } from "../../calendars/eventMove";
import { getCalendarOptions } from "./calendarAccountCommands";
import { toEventInput } from "../../events/utils/eventMove";
import { getEventStart } from "../../events/utils/eventRange";
import { createDateCommand } from "./calendarDateCommand";
import type { DateCommandContext } from "./calendarDateCommand";
import { rescheduleEvent } from "./calendarEventDestination";
import { copyEvent, pasteEventDraft } from "../../events/utils/eventClipboard";
import { getMinuteOfDay } from "./timeGridLayout";
import { completeCalendar, describeDraft, parseNewEvent } from "./newEventArguments";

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
  calendars: readonly Calendar[];
  dates: DateCommandContext;
  onReveal: (date: Date) => void;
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
  calendars,
  dates,
  onReveal,
  eventAnchor,
}: EventCommandContext): CommandRegistry {
  const { state } = overlay;
  const newEvent = { calendars, duration, today: dates.today, format: dates.format };
  const actionable =
    !busy &&
    ((state.mode === "details" && !state.deleteConfirmation) ||
      (state.mode === "closed" && selectedEvent !== null));
  const selectedEventWritable =
    selectedEvent !== null &&
    writableCalendarIds.has(selectedEvent.calendarId ?? DEFAULT_CALENDAR_ID);
  const createAtCursor = () => overlay.create(createEventDraft(selectedDate, minute, duration));
  const anchorFor = (event: CalendarEvent) => eventAnchor ?? getAnchor(event);
  const noEvent = selectedEvent ? "This event cannot be changed here." : "Select an event first.";
  const changeable = actionable && selectedEventWritable && !selectedEvent?.readOnly;
  const contextual = selectedEvent !== null;
  const start = selectedEvent && getEventStart(selectedEvent);
  const origin = calendars.find(
    ({ id }) => id === (selectedEvent?.calendarId ?? DEFAULT_CALENDAR_ID),
  );

  return {
    "event.create": {
      enabled: !busy,
      execute: (_, argument) => {
        const parsed = argument ? parseNewEvent(argument, newEvent) : null;

        if (!parsed?.ok) return createAtCursor();
        overlay.create(parsed.draft);
      },
      resolve: (text): ArgumentResult => {
        const parsed = parseNewEvent(text, newEvent);

        return parsed.ok
          ? { ok: true, value: text, description: describeDraft(parsed.draft, dates) }
          : parsed;
      },
      options: (text) => completeCalendar(text, calendars),
    },
    "event.open": {
      contextual,
      label: selectedEvent ? undefined : "New event at the cursor",
      enabled: !busy,
      execute: () =>
        selectedEvent ? overlay.show(selectedEvent.id, anchorFor(selectedEvent)) : createAtCursor(),
    },
    "event.edit": {
      contextual,
      enabled: changeable,
      unavailable: noEvent,
      execute: () =>
        state.mode === "details"
          ? overlay.edit()
          : selectedEvent && overlay.show(selectedEvent.id, anchorFor(selectedEvent), "edit"),
    },
    "event.duplicate": {
      contextual,
      enabled: actionable && selectedEvent !== null && !isRecurringOccurrence(selectedEvent),
      unavailable: selectedEvent
        ? "Repeating events cannot be duplicated."
        : "Select an event first.",
      execute: () => {
        const draft =
          selectedEvent &&
          start &&
          pasteEventDraft(copyEvent(selectedEvent), getDateKey(start), getMinuteOfDay(start));

        if (draft) overlay.create(draft);
      },
    },
    "event.move": {
      ...createDateCommand(
        { ...dates, selected: start ?? undefined },
        (destination) => {
          const input = selectedEvent && rescheduleEvent(selectedEvent, destination);

          if (!selectedEvent || !input?.ok) return;
          overlay.dismiss();
          onReveal(destination.date);
          void reschedule.reschedule(selectedEvent, input.event);
        },
        (destination) => {
          const input = selectedEvent && rescheduleEvent(selectedEvent, destination);

          return input && !input.ok ? input.message : null;
        },
      ),
      contextual,
      enabled: changeable && !reschedule.scopePrompt,
      unavailable: noEvent,
    },
    "event.changeCalendar": {
      contextual,
      enabled:
        changeable && !reschedule.scopePrompt && !isRecurringOccurrence(selectedEvent) && !!origin,
      unavailable:
        selectedEvent && isRecurringOccurrence(selectedEvent)
          ? "Repeating events cannot change calendar here."
          : noEvent,
      options: () =>
        getCalendarOptions(
          calendars.filter((calendar) => origin && canMoveEventBetween(origin, calendar)),
          ({ id }) => ({ selected: id === origin?.id }),
        ),
      execute: (_, calendarId) => {
        if (!selectedEvent || !calendarId || calendarId === origin?.id) return;
        overlay.dismiss();
        void reschedule.reschedule(selectedEvent, { ...toEventInput(selectedEvent), calendarId });
      },
    },
    "event.delete": {
      contextual,
      enabled: actionable && selectedEventWritable,
      unavailable: noEvent,
      execute: () =>
        state.mode === "details"
          ? overlay.requestDelete()
          : selectedEvent && overlay.confirmDelete(selectedEvent.id, anchorFor(selectedEvent)),
    },
    "event.copy": {
      contextual,
      enabled: selectedEvent !== null && !isRecurringOccurrence(selectedEvent) && !busy,
      unavailable: selectedEvent ? "Repeating events cannot be copied." : "Select an event first.",
      execute: () => selectedEvent && copy(selectedEvent),
    },
    "event.paste": {
      enabled: pastedDraft !== null && !busy,
      unavailable: "Copy an event first.",
      execute: () => pastedDraft && overlay.create(pastedDraft),
    },
    "event.undo": {
      enabled: Boolean(reschedule.notice?.undo) && !reschedule.pending,
      unavailable: "There is no recent move to undo.",
      execute: () => void reschedule.undo(),
    },
    "event.focus": {
      enabled: eventHintsEnabled && focus.hasEvents,
      unavailable: "No events are visible.",
      execute: () => {
        openEventHints();
      },
    },
    "event.next": { enabled: focus.scope, execute: focus.next },
    "event.previous": { enabled: focus.scope, execute: focus.previous },
  };
}
