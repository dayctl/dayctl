import { useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";

import type { CalendarEvent, MutationScope } from "../../event.types";
import type { InvitationRepository } from "../../repositories/eventRepository";
import type { Calendar } from "../../../calendars/calendar.types";
import type { EventOverlayController } from "../../hooks/useEventOverlay";
import { EventDetails } from "./EventDetails";
import { EventEditor } from "./EventEditor";
import { EventPopover } from "./EventPopover";
import { EventSheet } from "./EventSheet";
import { EventEditorContext } from "./eventEditorContext";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";

interface EventOverlayProps {
  overlay: EventOverlayController;
  events: readonly CalendarEvent[];
  calendars: readonly Calendar[];
  compact: boolean;
  invitations?: InvitationRepository;
  renderTask?: (taskId: string) => ReactNode;
  onRequestDelete: () => void;
  onDelete: (event: CalendarEvent, scope: MutationScope) => Promise<void>;
}

export function EventOverlay({
  overlay,
  events,
  calendars,
  compact,
  invitations,
  renderTask,
  onRequestDelete,
  onDelete,
}: EventOverlayProps) {
  const { state, restoreRef, busyRef, dismiss } = overlay;
  const event = "eventId" in state ? events.find((item) => item.id === state.eventId) : undefined;
  const open = state.mode === "create" || (state.mode !== "closed" && event) ? state : null;
  const [sheet, setSheet] = useState(compact);
  if (!open && sheet !== compact) setSheet(compact);
  const Surface = sheet ? EventSheet : EventPopover;
  const { vimEnabled } = usePreferences().preferences;
  const editor = useContext(EventEditorContext);

  function handleEscape() {
    if (busyRef.current) {
      return;
    }

    if (editor?.scopeChoice) {
      editor.cancelScope();
      return;
    }

    if (vimEnabled && overlay.editing) {
      const { mode, setMode, sequence } = overlay.editorKeyboard;

      if (sequence.cancel()) return;

      if (mode === "insert" || mode === "command") {
        setMode("normal");
        return;
      }
    }

    overlay.escape();
  }

  useEffect(() => {
    if (open) {
      restoreRef.current = open;
      return;
    }

    const shown = restoreRef.current;
    if (state.mode === "details" && shown?.mode === "details" && shown.eventId === state.eventId) {
      dismiss();
    }
  }, [open, state, dismiss, restoreRef]);

  return (
    <Surface state={open} restoreRef={restoreRef} onDismiss={dismiss} onEscape={handleEscape}>
      {event?.task ? (
        renderTask?.(event.task.id)
      ) : open?.mode === "details" && event ? (
        <EventDetails
          key={event.id}
          event={event}
          calendars={calendars}
          invitations={invitations}
          busyRef={busyRef}
          confirmDelete={open.deleteConfirmation ?? false}
          onEdit={overlay.edit}
          onClose={dismiss}
          onRequestDelete={onRequestDelete}
          onCancelDelete={overlay.cancelDelete}
          onDelete={(scope) => onDelete(event, scope)}
        />
      ) : (
        <EventEditor
          key={open && "eventId" in open ? open.eventId : "create"}
          keyboard={overlay.editorKeyboard}
          onCancel={overlay.escape}
        />
      )}
    </Surface>
  );
}
