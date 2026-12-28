import type { Dispatch, SetStateAction } from "react";

import type { Calendar, CalendarGroupUpdate, CalendarPlacement } from "./calendar.types";
import { applyPlacement } from "./calendarOrder";
import type { CalendarRepository } from "./calendarRepository";

const FAILURE = "Unable to change calendar groups.";

export function createCalendarGroupActions(
  repository: CalendarRepository,
  run: (task: Promise<unknown>, fallback: string) => Promise<boolean>,
  setCalendars: Dispatch<SetStateAction<Calendar[]>>,
) {
  const target = repository.groups;
  if (!target) return null;

  return {
    create: (name: string, calendarId?: string) =>
      run(
        target
          .create(name)
          .then((group) => (calendarId ? target.assign(calendarId, group.id) : undefined)),
        FAILURE,
      ),
    update: (update: CalendarGroupUpdate) => run(target.update(update), FAILURE),
    reorder: (ids: readonly string[]) => run(target.reorder(ids), FAILURE),
    remove: (id: string) => run(target.remove(id), FAILURE),
    assign: (calendarId: string, groupId: string | null) =>
      run(target.assign(calendarId, groupId), FAILURE),
    place: async (placement: CalendarPlacement) => {
      setCalendars((current) => applyPlacement(current, placement));
      const saved = await run(target.place(placement), FAILURE);
      if (!saved) await repository.list().then(setCalendars, () => undefined);
      return saved;
    },
  };
}

export type CalendarGroupActions = NonNullable<ReturnType<typeof createCalendarGroupActions>>;
