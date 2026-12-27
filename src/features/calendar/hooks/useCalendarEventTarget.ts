import { useEffect, useRef } from "react";

import { tauriReminders } from "../../../platform/tauri/reminders";
import type { CalendarEventTarget } from "../../../platform/tauri/reminders";
import { calendarDateToLocalDate, getDateKey } from "../../../shared/calendarDate";
import { useStableCallback } from "../../../shared/useStableCallback";
import type { EventOverlayController } from "../../events/hooks/useEventOverlay";

interface CalendarEventTargetOptions {
  overlay: EventOverlayController;
  blocked: boolean;
  onSelectDate: (date: Date) => void;
}

export function useCalendarEventTarget({
  overlay,
  blocked,
  onSelectDate,
}: CalendarEventTargetOptions) {
  const pending = useRef<CalendarEventTarget | null>(null);
  const waiting = blocked || overlay.editing;

  const openPending = useStableCallback(() => {
    const target = pending.current;

    if (!target || waiting) return;
    pending.current = null;

    const date = target.allDay
      ? calendarDateToLocalDate(target.startsAt)
      : new Date(target.startsAt);

    if (Number.isNaN(date.getTime())) return;

    date.setHours(0, 0, 0, 0);
    onSelectDate(date);
    if (target.eventId) {
      overlay.show(target.eventId, { source: "calendar", date: getDateKey(date) });
    }
  });

  const open = useStableCallback((target: CalendarEventTarget) => {
    pending.current = target;
    openPending();
  });

  useEffect(() => {
    if (!tauriReminders.supported()) return;

    let active = true;
    const take = () =>
      void tauriReminders.takePendingOpen().then(
        (next) => {
          if (active && next) open(next);
        },
        () => undefined,
      );
    const stop = tauriReminders.subscribeToOpen(take);

    take();

    return () => {
      active = false;
      stop();
    };
  }, [open]);

  useEffect(() => {
    if (!waiting) openPending();
  }, [waiting, openPending]);

  return open;
}
