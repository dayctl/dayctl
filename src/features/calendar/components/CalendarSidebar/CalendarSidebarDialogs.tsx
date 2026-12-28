import type { Calendar, UserCalendarGroup } from "../../../calendars/calendar.types";
import { CalendarAccessDialog } from "../../../calendars/access/CalendarAccessDialog";
import { canRenameCalendar } from "../../../calendars/calendarRename";
import type { CalendarRepository } from "../../../calendars/calendarRepository";
import type { useCalendars } from "../../../calendars/useCalendars";
import type { CalendarEvent } from "../../../events/event.types";
import { CalendarSidebarCalendarDialog } from "./CalendarSidebarCalendarDialog";
import { CalendarSidebarDiscardDialog } from "./CalendarSidebarDiscardDialog";
import { CalendarSidebarGroupDialog } from "./CalendarSidebarGroupDialog";

export type CalendarSidebarDialogState =
  | { mode: "edit" | "delete" | "share" | "discard" | "createGroup"; calendar: Calendar }
  | { mode: "renameGroup" | "deleteGroup"; group: UserCalendarGroup }
  | { mode: "shareGroup"; group: UserCalendarGroup; calendars: readonly Calendar[] };

interface CalendarSidebarDialogsProps {
  state: CalendarSidebarDialogState;
  events: readonly CalendarEvent[] | null;
  controller: ReturnType<typeof useCalendars>;
  access?: CalendarRepository["access"];
  onClose: () => void;
}

function restoreFocus(state: CalendarSidebarDialogState) {
  const selector =
    "calendar" in state
      ? `[data-calendar-id="${state.calendar.id}"] .calendar-sidebar__calendar-actions`
      : `[data-calendar-list="${state.group.id}"] [data-sortable-handle]`;

  (
    document.querySelector<HTMLElement>(selector) ??
    document.querySelector<HTMLElement>("[data-add-calendar]") ??
    document.getElementById("main-content")
  )?.focus({ preventScroll: true });
}

export function CalendarSidebarDialogs({
  state,
  events,
  controller: { calendars, error, groupActions, save, deleteLocal, discardInaccessible },
  access,
  onClose,
}: CalendarSidebarDialogsProps) {
  const failed = () => Promise.resolve(false);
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
    case "share":
      return access ? (
        <CalendarAccessDialog
          calendar={state.calendar}
          others={calendars}
          access={access}
          onClose={onClose}
          onCloseAutoFocus={onCloseAutoFocus}
        />
      ) : null;
    case "shareGroup":
      return access ? (
        <CalendarAccessDialog
          calendar={state.calendars[0]}
          title={`Share ${state.group.name}`}
          others={state.calendars}
          selected={state.calendars.map(({ id }) => id)}
          access={access}
          onClose={onClose}
          onCloseAutoFocus={onCloseAutoFocus}
        />
      ) : null;
    case "discard":
      return (
        <CalendarSidebarDiscardDialog
          calendar={state.calendar}
          onConfirm={() => discardInaccessible(state.calendar.id)}
          onClose={onClose}
          onCloseAutoFocus={onCloseAutoFocus}
        />
      );
    case "createGroup":
      return (
        <CalendarSidebarGroupDialog
          state={{ mode: "create" }}
          error={error}
          onSubmit={(name) => groupActions?.create(name, state.calendar.id) ?? failed()}
          onClose={onClose}
          onCloseAutoFocus={onCloseAutoFocus}
        />
      );
    case "renameGroup":
    case "deleteGroup": {
      const { group, mode } = state;

      return (
        <CalendarSidebarGroupDialog
          state={{ mode: mode === "renameGroup" ? "rename" : "delete", group }}
          error={error}
          onSubmit={(name) =>
            (mode === "renameGroup"
              ? groupActions?.update({ id: group.id, name })
              : groupActions?.remove(group.id)) ?? failed()
          }
          onClose={onClose}
          onCloseAutoFocus={onCloseAutoFocus}
        />
      );
    }
  }
}
