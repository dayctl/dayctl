import { useMemo } from "react";

import type { Calendar } from "../../calendars/calendar.types";
import type { CalendarEvent } from "../../events/event.types";
import { withEventPermissions } from "../../events/utils/eventPermissions";

export function usePermittedEvents<T extends readonly CalendarEvent[]>(
  events: T,
  calendars: readonly Calendar[],
) {
  return useMemo(() => withEventPermissions(events, calendars), [events, calendars]);
}
