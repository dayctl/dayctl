import { useEffect, useRef, useState } from "react";

import type {
  CalendarEvent,
  CreateEventInput,
  MutationScope,
  SeriesMutationResult,
  UpdateOccurrenceInput,
} from "../../events/event.types";
import { getViewerTimeZone } from "../../../shared/viewerTimeZone";
import { isSameEventContent, toEventInput } from "../../events/utils/eventMove";

export interface RescheduleNotice {
  message: string;
  failed: boolean;
  undo?: { before: CalendarEvent; saved: CalendarEvent };
}

export interface RescheduleScopePrompt {
  before: CalendarEvent;
  input: CreateEventInput;
}

const NOTICE_MS = 8000;
const FAILURE = "Couldn’t save the change. The event is unchanged.";

export function useEventReschedule(
  events: readonly CalendarEvent[],
  updateEvent: (id: string, input: CreateEventInput) => Promise<CalendarEvent>,
  updateOccurrence?: (input: UpdateOccurrenceInput) => Promise<SeriesMutationResult>,
) {
  const eventsRef = useRef(events);
  const saving = useRef(false);
  const [pending, setPending] = useState<CalendarEvent | null>(null);
  const [notice, setNotice] = useState<RescheduleNotice | null>(null);
  const [scopePrompt, setScopePrompt] = useState<RescheduleScopePrompt | null>(null);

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

  async function save<T>(
    id: string,
    input: CreateEventInput,
    failure: string,
    write: () => Promise<T>,
  ) {
    saving.current = true;
    setNotice(null);
    setPending({ ...input, id });

    try {
      return await write();
    } catch {
      setNotice({ message: failure, failed: true });
      return null;
    } finally {
      saving.current = false;
      setPending(null);
    }
  }

  async function reschedule(before: CalendarEvent, input: CreateEventInput) {
    if (saving.current || scopePrompt) {
      return;
    }

    if (before.occurrence) {
      if (updateOccurrence) setScopePrompt({ before, input });
      return;
    }

    const saved = await save(before.id, input, FAILURE, () => updateEvent(before.id, input));

    if (saved) {
      setNotice({ message: "Event rescheduled", failed: false, undo: { before, saved } });
    }
  }

  async function chooseScope(scope: MutationScope) {
    const prompt = scopePrompt;

    if (!prompt?.before.occurrence || !updateOccurrence || saving.current) {
      return;
    }

    const { seriesId, originalStart, revision } = prompt.before.occurrence;
    setScopePrompt(null);

    const result = await save(prompt.before.id, prompt.input, FAILURE, () =>
      updateOccurrence({
        target: { seriesId, originalStart, revision },
        scope,
        event: prompt.input,
        timeZone: getViewerTimeZone(),
      }),
    );

    if (result) setNotice({ message: "Event rescheduled", failed: false });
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

    const before = toEventInput(change.before);
    const restored = await save(
      current.id,
      before,
      "Couldn’t undo. The event stays where it was saved.",
      () => updateEvent(current.id, before),
    );

    if (restored) {
      setNotice({ message: "Change undone", failed: false });
    }
  }

  return {
    pending,
    notice,
    reschedule,
    scopePrompt,
    chooseScope,
    cancelScope: () => setScopePrompt(null),
    undo,
    dismiss: () => setNotice(null),
  };
}
