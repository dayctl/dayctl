import type { CalendarEvent } from "../event.types";

export function reconcileEvents(events: CalendarEvent[], previous: CalendarEvent[]) {
  if (!previous.length) return events;
  const previousById = new Map(previous.map((event) => [event.id, event]));
  const reconciled = events.map((event) => {
    const candidate = previousById.get(event.id);
    return candidate && JSON.stringify(candidate) === JSON.stringify(event) ? candidate : event;
  });

  return reconciled.length === previous.length &&
    reconciled.every((event, index) => event === previous[index])
    ? previous
    : reconciled;
}
