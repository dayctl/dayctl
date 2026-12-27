import { useCallback, useEffect, useRef, useState } from "react";

import { tauriAgendaWindow } from "../../platform/tauri/agendaWindow";
import { addDays, getDateKey } from "../../shared/calendarDate";
import { getViewerTimeZone } from "../../shared/viewerTimeZone";
import type { CalendarEvent } from "../events/event.types";
import type { EventRepository } from "../events/repositories/eventRepository";
import { AGENDA_DAYS } from "./agendaSections";

export function useAgendaEvents(repository: EventRepository, today: string) {
  const [events, setEvents] = useState<readonly CalendarEvent[] | null>(null);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);

  const refresh = useCallback(async () => {
    const current = ++request.current;
    const now = new Date();

    try {
      const range = await repository.listRange({
        startDate: getDateKey(now),
        endDate: getDateKey(addDays(now, AGENDA_DAYS)),
        timeZone: getViewerTimeZone(),
      });

      if (current !== request.current) return;
      setEvents(range.events);
      setFailed(false);
    } catch {
      if (current === request.current) setFailed(true);
    }
  }, [repository]);

  useEffect(() => {
    let active = true;
    let stopListening: (() => void) | undefined;
    const reload = () => void refresh();
    const stopShown = tauriAgendaWindow.subscribeToShown(reload);

    reload();
    void repository
      .subscribe?.(reload)
      .then((stop) => {
        if (active) stopListening = stop;
        else stop();
      })
      .catch(() => undefined);

    return () => {
      active = false;
      stopShown();
      stopListening?.();
    };
  }, [repository, refresh, today]);

  return { events, failed, refresh };
}
