import type { CalendarEvent } from "../../events/event.types";
import { indexEventsByDate } from "../../events/utils/eventRange";

export interface DayActivity {
  eventCount: number;
  eventColors: readonly string[];
  taskCount: number;
}

export function getDayActivity(
  events: readonly CalendarEvent[],
  days: readonly Date[],
  calendarColors: ReadonlyMap<string, string>,
): ReadonlyMap<string, DayActivity> {
  const activity = new Map<string, DayActivity>();

  for (const [key, dayEvents] of indexEventsByDate(events, days).byDate) {
    const shown = dayEvents.flatMap((event) => {
      const color = calendarColors.get(event.calendarId ?? "local-personal");
      return color === undefined ? [] : [color];
    });

    if (shown.length) {
      activity.set(key, {
        eventCount: shown.length,
        eventColors: [...new Set(shown)].slice(0, 3),
        taskCount: 0,
      });
    }
  }

  return activity;
}
