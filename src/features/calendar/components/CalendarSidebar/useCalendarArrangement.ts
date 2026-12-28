import { useState } from "react";
import type { RefObject } from "react";

import type {
  Calendar,
  CalendarPlacement,
  UserCalendarGroup,
} from "../../../calendars/calendar.types";
import type { CalendarGroupActions } from "../../../calendars/calendarGroupActions";
import { describePlacement, placeCalendar, stepCalendar } from "../../../calendars/calendarOrder";
import { getAccountGroupId } from "../../../calendars/groupCalendars";
import { useCalendarDrag } from "./useCalendarDrag";

export function useCalendarArrangement(
  container: RefObject<HTMLElement | null>,
  calendars: readonly Calendar[],
  groups: readonly UserCalendarGroup[],
  actions: CalendarGroupActions | null | undefined,
) {
  const [announcement, setAnnouncement] = useState("");
  const findGroup = (id: string | null) => groups.find((group) => group.id === id);

  function place(placement: CalendarPlacement | null) {
    if (!actions || !placement) return;
    void actions.place(placement).then((saved) => {
      if (saved) {
        const { name } = findGroup(placement.groupId) ?? {};
        setAnnouncement(describePlacement(calendars, placement, name));
      }
    });
  }

  useCalendarDrag(
    container,
    (id, list) => {
      const calendar = calendars.find((item) => item.id === id);
      if (!actions || !calendar) return false;
      return findGroup(list) !== undefined || list === `account:${getAccountGroupId(calendar)}`;
    },
    (id, { list, before }) =>
      place(placeCalendar(calendars, id, findGroup(list)?.id ?? null, before)),
  );

  return {
    announcement,
    onMove: actions
      ? (calendar: Calendar, step: -1 | 1) => place(stepCalendar(calendars, calendar.id, step))
      : undefined,
    canMove: ({ id }: Calendar, step: -1 | 1) => stepCalendar(calendars, id, step) !== null,
    moveGroup: (id: string, index: number) => {
      const ids = groups.map((group) => group.id).filter((item) => item !== id);
      ids.splice(index, 0, id);
      void actions?.reorder(ids);
    },
  };
}
