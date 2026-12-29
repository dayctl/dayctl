import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import { getDateKey } from "../../../shared/calendarDate";
import type { CalendarEvent } from "../../events/event.types";
import type { EventOverlayController } from "../../events/hooks/useEventOverlay";
import { createEventDraft } from "../../events/utils/eventForm";
import type { useCalendarCommands } from "./useCalendarCommands";
import type { useCalendarNavigation } from "./useCalendarNavigation";

interface CalendarEventActionsOptions {
  navigation: ReturnType<typeof useCalendarNavigation>;
  keyboard: ReturnType<typeof useCalendarCommands>;
  overlay: EventOverlayController;
  manipulating: boolean;
}

export function useCalendarEventActions({
  navigation,
  keyboard,
  overlay,
  manipulating,
}: CalendarEventActionsOptions) {
  const { selectVisibleDate } = navigation;
  const { eventDuration } = usePreferences().preferences;

  function createAt(date: Date, startMinute?: number) {
    if (manipulating) {
      return;
    }

    selectVisibleDate(date);
    if (keyboard.planning.active) {
      return keyboard.planning.placeAt(getDateKey(date), startMinute);
    }

    if (startMinute !== undefined) {
      keyboard.setCursorMinute(startMinute);
    }

    overlay.create(createEventDraft(date, startMinute, eventDuration));
  }

  function showEvent(
    event: CalendarEvent,
    date: Date,
    edit = false,
    source: "calendar" | "timeline" = "calendar",
  ) {
    if (manipulating) {
      return;
    }

    selectVisibleDate(date);
    keyboard.selectEvent(event.id);
    overlay.show(
      event.id,
      { source, date: getDateKey(date) },
      edit && !event.readOnly && !event.task ? "edit" : "details",
    );
  }

  function showTimelineEvent(event: CalendarEvent, date: Date, edit?: boolean) {
    showEvent(event, date, edit, "timeline");
  }

  return { createAt, showEvent, showTimelineEvent };
}

export type CalendarEventActions = ReturnType<typeof useCalendarEventActions>;
