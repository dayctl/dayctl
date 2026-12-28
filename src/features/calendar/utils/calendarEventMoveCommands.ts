import type { CommandRegistry } from "../../../app/commands/command.types";
import type { Calendar } from "../../calendars/calendar.types";
import { DEFAULT_CALENDAR_ID } from "../../calendars/calendarColor";
import { canMoveEventBetween } from "../../calendars/eventMove";
import type { CalendarEvent } from "../../events/event.types";
import type { EventOverlayController } from "../../events/hooks/useEventOverlay";
import { toEventInput } from "../../events/utils/eventMove";
import { getEventStart } from "../../events/utils/eventRange";
import { isRecurringOccurrence } from "../../events/utils/occurrence";
import type { useEventReschedule } from "../hooks/useEventReschedule";
import { getCalendarOptions } from "./calendarAccountCommands";
import { createDateCommand } from "./calendarDateCommand";
import type { DateCommandContext } from "./calendarDateCommand";
import { rescheduleEvent } from "./calendarEventDestination";

interface EventMoveCommandContext {
  overlay: EventOverlayController;
  selectedEvent: CalendarEvent | null;
  reschedule: ReturnType<typeof useEventReschedule>;
  calendars: readonly Calendar[];
  dates: DateCommandContext;
  onReveal: (date: Date) => void;
  changeable: boolean;
  unavailable: string;
}

export function createEventMoveCommands({
  overlay,
  selectedEvent,
  reschedule,
  calendars,
  dates,
  onReveal,
  changeable,
  unavailable,
}: EventMoveCommandContext): CommandRegistry {
  const contextual = selectedEvent !== null;
  const start = selectedEvent && getEventStart(selectedEvent);
  const origin = calendars.find(
    ({ id }) => id === (selectedEvent?.calendarId ?? DEFAULT_CALENDAR_ID),
  );

  return {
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
      unavailable,
    },
    "event.changeCalendar": {
      contextual,
      enabled:
        selectedEvent !== null &&
        changeable &&
        !reschedule.scopePrompt &&
        !isRecurringOccurrence(selectedEvent) &&
        !!origin,
      unavailable:
        selectedEvent && isRecurringOccurrence(selectedEvent)
          ? "Repeating events cannot change calendar here."
          : unavailable,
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
  };
}
