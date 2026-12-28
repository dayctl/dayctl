import { useEffect, useRef, useState } from "react";

import type { CalendarEvent, CreateEventInput } from "../../events/event.types";
import { describeSaveFailure } from "../../events/utils/saveFailure";

export interface RescheduleNotice {
  message: string;
  failed: boolean;
  undo?: { before: CalendarEvent; saved: CalendarEvent };
  retry?: RescheduleScopePrompt;
}

export interface RescheduleScopePrompt {
  before: CalendarEvent;
  input: CreateEventInput;
}

const NOTICE_MS = 8000;

export function useEventSaves() {
  const saving = useRef(new Map<string, number>());
  const sequence = useRef(0);
  const [pendingEvents, setPendingEvents] = useState<CalendarEvent[]>([]);
  const [notice, setNotice] = useState<RescheduleNotice | null>(null);

  useEffect(() => {
    if (!notice || notice.failed) {
      return;
    }

    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);

    return () => window.clearTimeout(timer);
  }, [notice]);

  async function save<T>(
    id: string,
    input: CreateEventInput,
    failure: string,
    write: () => Promise<T>,
    retry?: RescheduleScopePrompt,
  ) {
    const revision = ++sequence.current;
    saving.current.set(id, revision);
    setNotice(null);
    setPendingEvents((current) => [
      ...current.filter((event) => event.id !== id),
      { ...input, id },
    ]);

    try {
      const saved = await write();
      return saving.current.get(id) === revision ? saved : null;
    } catch (reason) {
      if (saving.current.get(id) === revision) {
        setNotice({ message: describeSaveFailure(reason, failure), failed: true, retry });
      }
      return null;
    } finally {
      if (saving.current.get(id) === revision) {
        saving.current.delete(id);
        setPendingEvents((current) => current.filter((event) => event.id !== id));
      }
    }
  }

  return {
    pendingEvents,
    notice,
    setNotice,
    isSaving: (id: string) => saving.current.has(id),
    save,
  };
}
