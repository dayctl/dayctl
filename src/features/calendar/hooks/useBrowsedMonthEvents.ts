import { useEffect, useState } from "react";

import type { CalendarEvent } from "../../events/event.types";
import type { EventRepository } from "../../events/repositories/eventRepository";
import { addMonths, calendarDateToLocalDate, getDateKey } from "../../../shared/calendarDate";
import { useViewerTimeZone } from "../../../shared/viewerTimeZone";

export interface DayActivitySource {
  repository: EventRepository;
  revision: number;
}

export function useBrowsedMonthEvents(source: DayActivitySource | undefined, month: string | null) {
  const timeZone = useViewerTimeZone();
  const [loaded, setLoaded] = useState<{ month: string; events: CalendarEvent[] } | null>(null);
  const repository = source?.repository;
  const revision = source?.revision;

  useEffect(() => {
    if (!repository || !month) return;
    let cancelled = false;
    const start = calendarDateToLocalDate(month);

    repository
      .listRange({ startDate: month, endDate: getDateKey(addMonths(start, 1)), timeZone })
      .then(({ events }) => {
        if (!cancelled) setLoaded({ month, events });
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [repository, revision, month, timeZone]);

  return month && loaded?.month === month ? loaded.events : null;
}
