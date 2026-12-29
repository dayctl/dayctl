import { useEffect, useRef, useState } from "react";

import type {
  CalendarEvent,
  CreateEventInput,
  MutationScope,
  SeriesMutationResult,
  UpdateOccurrenceInput,
} from "../../events/event.types";
import type { RepeatingDrag } from "../../../app/preferences/preferenceOptions";
import { scopeRestrictions } from "../../events/utils/seriesCapabilities";
import { getViewerTimeZone } from "../../../shared/viewerTimeZone";
import { isSameEventContent, toEventInput } from "../../events/utils/eventMove";
import { useEventSaves } from "./useEventSaves";
import type { RescheduleScopePrompt } from "./useEventSaves";

const FAILURE = "Couldn’t save the change.";

export function useEventReschedule(
  events: readonly CalendarEvent[],
  updateEvent: (id: string, input: CreateEventInput) => Promise<CalendarEvent>,
  updateOccurrence?: (input: UpdateOccurrenceInput) => Promise<SeriesMutationResult>,
  repeatingDrag: RepeatingDrag = "ask",
) {
  const eventsRef = useRef(events);
  const { pendingEvents, notice, setNotice, isSaving, save } = useEventSaves();
  const [asked, setScopePrompt] = useState<RescheduleScopePrompt | null>(null);
  const scopePrompt = asked && events.some((event) => event.id === asked.before.id) ? asked : null;
  const pending = scopePrompt
    ? { ...scopePrompt.before, ...scopePrompt.input, id: scopePrompt.before.id }
    : (pendingEvents[pendingEvents.length - 1] ?? null);

  useEffect(() => {
    eventsRef.current = events;
  });

  async function reschedule(before: CalendarEvent, input: CreateEventInput) {
    if (scopePrompt) {
      return;
    }

    if (before.occurrence) {
      if (!updateOccurrence) return;

      if (repeatingDrag === "occurrence" && !scopeRestrictions(before.occurrence).occurrence) {
        await apply({ before, input }, "occurrence");
      } else {
        setScopePrompt({ before, input });
      }

      return;
    }

    const saved = await save(before.id, input, FAILURE, () => updateEvent(before.id, input), {
      before,
      input,
    });

    if (saved) {
      const message =
        before.calendarId === saved.calendarId ? "Event rescheduled" : "Calendar changed";

      setNotice({ message, failed: false, undo: { before, saved } });
    }
  }

  async function chooseScope(scope: MutationScope) {
    if (!scopePrompt || isSaving(scopePrompt.before.id)) {
      return;
    }

    setScopePrompt(null);
    await apply(scopePrompt, scope);
  }

  async function apply(prompt: RescheduleScopePrompt, scope: MutationScope) {
    if (!prompt.before.occurrence || !updateOccurrence) {
      return;
    }

    const latest = latestOf(prompt.before);
    const { seriesId, originalStart, revision } = latest.occurrence ?? prompt.before.occurrence;
    const result = await save(
      prompt.before.id,
      prompt.input,
      FAILURE,
      () =>
        updateOccurrence({
          target: { seriesId, originalStart, revision },
          scope,
          event: prompt.input,
          timeZone: getViewerTimeZone(),
        }),
      prompt,
    );

    if (result) setNotice({ message: "Event rescheduled", failed: false });
  }

  function latestOf(before: CalendarEvent) {
    const current = eventsRef.current.find((event) => event.id === before.id);

    return current && isSameEventContent(current, before) ? current : before;
  }

  async function retry() {
    const failed = notice?.retry;

    if (failed) await reschedule(latestOf(failed.before), failed.input);
  }

  async function undo() {
    const change = notice?.undo;

    if (!change || isSaving(change.saved.id)) {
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

  const canUndo: boolean = notice?.undo !== undefined && pendingEvents.length === 0 && !scopePrompt;

  return {
    pending,
    pendingEvents: scopePrompt
      ? [...pendingEvents.filter((event) => event.id !== scopePrompt.before.id), pending]
      : pendingEvents,
    notice,
    canUndo,
    reschedule,
    scopePrompt,
    chooseScope,
    cancelScope: () => setScopePrompt(null),
    undo,
    retry,
    dismiss: () => setNotice(null),
  };
}
