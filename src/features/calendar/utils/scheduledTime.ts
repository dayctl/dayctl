import type { CalendarEvent } from "../../events/event.types";

export function getScheduledMinutes(
  events: readonly CalendarEvent[],
  rangeStart: number,
  rangeEnd: number,
): number {
  const intervals = events
    .filter((event) => !event.allDay)
    .map((event) => [
      Math.max(rangeStart, Date.parse(event.startsAt)),
      Math.min(rangeEnd, Date.parse(event.endsAt)),
    ])
    .filter(([start, end]) => end > start)
    .sort(([a], [b]) => a - b);
  let total = 0;
  let covered = rangeStart;

  for (const [start, end] of intervals) {
    total += Math.max(0, end - Math.max(start, covered));
    covered = Math.max(covered, end);
  }

  return Math.round(total / 60_000);
}

export function formatScheduledTime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;

  if (!hours) return `${rest}m scheduled`;

  return rest ? `${hours}h ${rest}m scheduled` : `${hours}h scheduled`;
}
