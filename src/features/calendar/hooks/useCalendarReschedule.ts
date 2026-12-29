import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import type { CalendarEvent, CreateEventInput } from "../../events/event.types";
import type { useCalendarEvents } from "../../events/hooks/useCalendarEvents";
import type { TasksController } from "../../tasks/hooks/useTasksController";
import { saveTaskItem } from "../../tasks/utils/taskCalendarItems";
import { useEventReschedule } from "./useEventReschedule";

export function useCalendarReschedule(
  events: readonly CalendarEvent[],
  store: Pick<ReturnType<typeof useCalendarEvents>, "updateEvent" | "updateOccurrence">,
  { notice, actions, snapshot }: TasksController,
): ReturnType<typeof useEventReschedule> {
  const { repeatingDrag } = usePreferences().preferences;
  const saves = useEventReschedule(
    events,
    store.updateEvent,
    store.updateOccurrence,
    repeatingDrag,
  );

  return {
    ...saves,
    notice: notice.notice ? null : saves.notice,
    canUndo: Boolean(notice.notice?.undo) || saves.canUndo || snapshot.undo.length > 0,
    reschedule: async (before: CalendarEvent, input: CreateEventInput) => {
      if (before.task) {
        const title = saveTaskItem(actions, before, input);
        if (title) notice.show({ title, undo: true });
        return;
      }
      notice.dismiss();
      await saves.reschedule(before, input);
    },
    undo: async () => {
      if (notice.notice?.undo || !saves.canUndo) actions.undo();
      else await saves.undo();
    },
  };
}
