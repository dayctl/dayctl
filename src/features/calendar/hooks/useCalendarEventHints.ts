import type { RefObject } from "react";

import { calendarDateToLocalDate, getDateKey } from "../../../shared/calendarDate";
import type { CalendarEvent } from "../../events/event.types";
import type { CalendarCursor } from "../utils/calendarCursor";
import { getEventCursor } from "../utils/calendarEventOrder";
import type { useCalendarNavigation } from "./useCalendarNavigation";
import type { useEventFocus } from "./useEventFocus";
import type { useEventReschedule } from "./useEventReschedule";
import { useEventHints } from "./useEventHints";

interface CalendarEventHintsOptions {
  rootRef: RefObject<HTMLDivElement | null>;
  navigation: ReturnType<typeof useCalendarNavigation>;
  events: readonly CalendarEvent[];
  focus: ReturnType<typeof useEventFocus>;
  cursorMinute: number;
  visibleHours: { fullDay: boolean; startHour: number; endHour: number };
  vimEnabled: boolean;
  normalMode: boolean;
  overlayClosed: boolean;
  manipulating: boolean;
  installationLocked: boolean;
  searchOpen: boolean;
  workspaceBlocked: boolean;
  reschedule: ReturnType<typeof useEventReschedule>;
  onExpandVisibleHours: () => void;
}

export function useCalendarEventHints({
  rootRef,
  navigation,
  events,
  focus,
  cursorMinute,
  visibleHours,
  vimEnabled,
  normalMode,
  overlayClosed,
  manipulating,
  installationLocked,
  searchOpen,
  workspaceBlocked,
  reschedule,
  onExpandVisibleHours,
}: CalendarEventHintsOptions) {
  const { selectedDate, anchorDate, view } = navigation;
  const enabled =
    vimEnabled &&
    normalMode &&
    overlayClosed &&
    !manipulating &&
    !installationLocked &&
    !searchOpen &&
    !workspaceBlocked &&
    !reschedule.pending;
  const sessionKey = `${getDateKey(selectedDate)}|${getDateKey(anchorDate)}|${view}|${visibleHours.fullDay}|${visibleHours.startHour}|${visibleHours.endHour}`;

  return {
    ...useEventHints({
      rootRef,
      enabled,
      sessionKey,
      candidatesVersion: events,
      onSelect: ({ eventId, date }) => {
        const event = events.find((item) => item.id === eventId);

        if (!event) {
          return;
        }

        const target: CalendarCursor = getEventCursor(event);
        const minute = getDateKey(target.date) === date ? target.minute : cursorMinute;

        if (
          !visibleHours.fullDay &&
          (minute < visibleHours.startHour * 60 || minute >= visibleHours.endHour * 60)
        ) {
          onExpandVisibleHours();
        }

        focus.activate(event, { date: calendarDateToLocalDate(date), minute });
      },
    }),
    enabled,
  };
}
