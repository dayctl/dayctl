import { addDays, getDateKey } from "../../../shared/calendarDate";
import { getViewerTimeZone } from "../../../shared/viewerTimeZone";
import type { CalendarEvent } from "../event.types";
import type { EventRepository } from "../repositories/eventRepository";
import { compareEvents } from "./eventRange";

const DAYS = 31;

export async function findNextEvent(
  repository: EventRepository,
  visibleCalendarIds: ReadonlySet<string>,
  now: Date,
): Promise<CalendarEvent | null> {
  const { events } = await repository.listRange({
    startDate: getDateKey(now),
    endDate: getDateKey(addDays(now, DAYS)),
    timeZone: getViewerTimeZone(),
  });

  return (
    events
      .filter(
        (event) =>
          !event.allDay &&
          new Date(event.startsAt) > now &&
          visibleCalendarIds.has(event.calendarId ?? "local-personal"),
      )
      .sort(compareEvents)[0] ?? null
  );
}

export async function findNextTarget(
  repository: EventRepository,
  visibleCalendarIds: ReadonlySet<string>,
) {
  const next = await findNextEvent(repository, visibleCalendarIds, new Date());

  if (!next) throw new Error("There is no event in the next 31 days.");

  return { eventId: next.id, startsAt: next.startsAt, allDay: false };
}
