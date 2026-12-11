import { useEffect, useRef, useState } from "react";

import type { CalendarEvent, CreateEventInput } from "../../events/event.types";
import { isSameEventContent, toEventInput } from "../../events/utils/eventMove";

export interface RescheduleNotice {
  message: string;
  failed: boolean;
  undo?: { before: CalendarEvent; saved: CalendarEvent };
}

const NOTICE_MS = 8000;

export function useEventReschedule(
  events: readonly CalendarEvent[],
  updateEvent: (id: string, input: CreateEventInput) => Promise<CalendarEvent>,
) {
  const eventsRef = useRef(events);
  const saving = useRef(false);
  const [pending, setPending] = useState<CalendarEvent | null>(null);
  const [notice, setNotice] = useState<RescheduleNotice | null>(null);

  useEffect(() => {
    eventsRef.current = events;
  });

  useEffect(() => {
    if (!notice || notice.failed) {
      return;
    }

    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);

    return () => window.clearTimeout(timer);
  }, [notice]);

  async function save(id: string, input: CreateEventInput, failure: string) {
    saving.current = true;
    setNotice(null);
    setPending({ ...input, id });

    try {
      return await updateEvent(id, input);
    } catch {
      setNotice({ message: failure, failed: true });
      return null;
    } finally {
      saving.current = false;
      setPending(null);
    }
  }

  async function reschedule(before: CalendarEvent, input: CreateEventInput) {
    if (saving.current || before.occurrence) {
      return;
    }

    const saved = await save(before.id, input, "Couldn’t save the change. The event is unchanged.");

    if (saved) {
      setNotice({ message: "Event rescheduled", failed: false, undo: { before, saved } });
    }
  }

  async function undo() {
    const change = notice?.undo;

    if (!change || saving.current) {
      return;
    }

    const current = eventsRef.current.find((event) => event.id === change.saved.id);

    if (!current || !isSameEventContent(current, change.saved)) {
      setNotice({
        message: "This event has changed since, so it can’t be undone.",
        failed: true,
      });
      return;
    }

    const restored = await save(
      current.id,
      toEventInput(change.before),
      "Couldn’t undo. The event stays where it was saved.",
    );

    if (restored) {
      setNotice({ message: "Change undone", failed: false });
    }
  }

  return {
    pending,
    notice,
    reschedule,
    undo,
    dismiss: () => setNotice(null),
  };
}
