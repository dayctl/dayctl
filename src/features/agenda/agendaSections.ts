import { addDays, getDateKey } from "../../shared/calendarDate";
import type { CalendarEvent } from "../events/event.types";
import {
  compareEvents,
  eventOccursOnDate,
  getEventStart,
  isEventPast,
} from "../events/utils/eventRange";

export const AGENDA_DAYS = 7;
const LONGEST = 20;
const NEXT_WITHIN_MS = 24 * 60 * 60_000;

export interface AgendaSection {
  key: string;
  kind: "now" | "next" | "day";
  date: Date;
  events: readonly CalendarEvent[];
}

export function getAgendaSections(events: readonly CalendarEvent[], now: Date): AgendaSection[] {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);

  const remaining = events.filter((event) => !isEventPast(event, now)).sort(compareEvents);
  const ongoing = remaining.filter((event) => !event.allDay && getEventStart(event) <= now);
  const upcoming = remaining.filter((event) => !ongoing.includes(event));
  const first = upcoming.find((event) => !event.allDay);
  const nextStart = first && getEventStart(first).getTime();
  const next = upcoming.filter(
    (event) =>
      !event.allDay &&
      nextStart !== undefined &&
      nextStart - now.getTime() <= NEXT_WITHIN_MS &&
      getEventStart(event).getTime() === nextStart,
  );
  const later = upcoming.filter((event) => !next.includes(event));
  let left = LONGEST - ongoing.length - next.length;

  const days = Array.from({ length: AGENDA_DAYS }, (_, index): AgendaSection => {
    const date = addDays(today, index);
    const found = later
      .filter((event) =>
        index === 0
          ? eventOccursOnDate(event, date)
          : getDateKey(getEventStart(event)) === getDateKey(date),
      )
      .slice(0, Math.max(0, left));

    left -= found.length;

    return { key: getDateKey(date), kind: "day", date, events: found };
  });

  const sections: AgendaSection[] = [
    { key: "now", kind: "now", date: today, events: ongoing },
    { key: "next", kind: "next", date: today, events: next },
    ...days,
  ];

  return sections.filter((section) => section.events.length > 0);
}
