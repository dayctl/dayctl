import type { Calendar } from "../../../calendars/calendar.types";
import { canRenameCalendar } from "../../../calendars/calendarRename";
import type { useCalendars } from "../../../calendars/useCalendars";
import type { CalendarEvent } from "../../../events/event.types";
import { CalendarSidebarCalendarDialog } from "./CalendarSidebarCalendarDialog";
import { CalendarSidebarDiscardDialog } from "./CalendarSidebarDiscardDialog";

export interface CalendarSidebarDialogState {
  mode: "edit" | "delete" | "discard";
  calendar: Calendar;
}

interface CalendarSidebarDialogsProps {
  state: CalendarSidebarDialogState;
  events: readonly CalendarEvent[] | null;
  controller: ReturnType<typeof useCalendars>;
  onClose: () => void;
}

function restoreFocus(state: CalendarSidebarDialogState) {
  const selector = `[data-calendar-id="${state.calendar.id}"] .calendar-sidebar__calendar-actions`;

  (
    document.querySelector<HTMLElement>(selector) ??
    document.querySelector<HTMLElement>("[data-add-calendar]") ??
    document.getElementById("main-content")
  )?.focus({ preventScroll: true });
}

export function CalendarSidebarDialogs({
  state,
  events,
  controller: { save, deleteLocal, discardInaccessible },
  onClose,
}: CalendarSidebarDialogsProps) {
  const onCloseAutoFocus = (event: Event) => {
    event.preventDefault();
    restoreFocus(state);
  };

  switch (state.mode) {
    case "edit":
    case "delete": {
      const { calendar, mode } = state;

      return (
        <CalendarSidebarCalendarDialog
          calendar={calendar}
          deleting={mode === "delete"}
          open
          eventCount={
            events ? events.filter((event) => event.calendarId === calendar.id).length : null
          }
          onOpenChange={(open) => {
            if (!open) onClose();
          }}
          onSave={(name, color) =>
            save(calendar, {
              id: calendar.id,
              color,
              ...(canRenameCalendar(calendar) && name !== calendar.name ? { name } : {}),
            })
          }
          onDelete={() => deleteLocal(calendar.id)}
          onCloseAutoFocus={onCloseAutoFocus}
        />
      );
    }
    case "discard":
      return (
        <CalendarSidebarDiscardDialog
          calendar={state.calendar}
          onConfirm={() => discardInaccessible(state.calendar.id)}
          onClose={onClose}
          onCloseAutoFocus={onCloseAutoFocus}
        />
      );
  }
}
