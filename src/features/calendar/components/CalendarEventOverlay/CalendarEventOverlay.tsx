import type { ReactNode } from "react";

import { calendarDateToLocalDate, getDateKey } from "../../../../shared/calendarDate";
import { EventEditorProvider } from "../../../events/components/EventOverlay/EventEditorProvider";
import { EventOverlay } from "../../../events/components/EventOverlay/EventOverlay";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import type { CalendarEvent, CreateEventInput, ReminderChange } from "../../../events/event.types";
import type { InvitationRepository } from "../../../events/repositories/eventRepository";
import type { Calendar } from "../../../calendars/calendar.types";
import type { useCalendarEvents } from "../../../events/hooks/useCalendarEvents";
import type { EventOverlayController } from "../../../events/hooks/useEventOverlay";
import { getEventStart } from "../../../events/utils/eventRange";
import { CalendarDraftProvider } from "../CalendarDraft/CalendarDraftProvider";

interface CalendarEventOverlayProps {
  overlay: EventOverlayController;
  store: ReturnType<typeof useCalendarEvents>;
  compact: boolean;
  onSelectDate: (date: Date) => void;
  onRequestDelete: () => void;
  calendars: readonly Calendar[];
  invitations?: InvitationRepository;
  children: ReactNode;
}

export function CalendarEventOverlay({
  overlay,
  store,
  compact,
  onSelectDate,
  onRequestDelete,
  calendars,
  invitations,
  children,
}: CalendarEventOverlayProps) {
  const { defaultReminders, allDayReminders } = usePreferences().preferences;

  function reveal(saved: CalendarEvent) {
    const date = getEventStart(saved);
    date.setHours(0, 0, 0, 0);
    onSelectDate(date);
    overlay.closeOnEvent(saved.id, getDateKey(date));
  }

  function revealSeries(startDate: string) {
    onSelectDate(calendarDateToLocalDate(startDate));
    overlay.close();
  }

  async function save(
    input: CreateEventInput,
    eventId: string | null,
    reminders?: ReminderChange,
  ): Promise<CalendarEvent> {
    return eventId
      ? store.updateEvent(eventId, input, reminders)
      : store.createEvent(input, reminders);
  }

  return (
    <EventEditorProvider
      state={overlay.state}
      events={store.events}
      busyRef={overlay.busyRef}
      onSubmit={save}
      onSaved={reveal}
      onCreateSeries={store.createSeries}
      onRepeatEvent={store.repeatEvent}
      onSeriesSaved={revealSeries}
      onUpdateOccurrence={store.updateOccurrence}
      calendars={calendars}
      reminderDefaults={{ timed: defaultReminders, allDay: allDayReminders }}
    >
      <CalendarDraftProvider>{children}</CalendarDraftProvider>
      <EventOverlay
        overlay={overlay}
        events={store.events}
        calendars={calendars}
        compact={compact}
        invitations={invitations}
        onRequestDelete={onRequestDelete}
        onDelete={async (event, scope) => {
          if (event.occurrence) {
            const { seriesId, originalStart, revision } = event.occurrence;
            if (!store.deleteOccurrence)
              throw new Error("Repeating events are not available here.");
            await store.deleteOccurrence({ target: { seriesId, originalStart, revision }, scope });
          } else await store.deleteEvent(event.id);
          overlay.close();
        }}
      />
    </EventEditorProvider>
  );
}
