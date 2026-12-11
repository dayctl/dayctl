import type { Dispatch, RefObject, SetStateAction } from "react";

import type { MutationScope, SeriesMutationResult, UpdateOccurrenceInput } from "../event.types";
import type {
  DiscardConfirmation,
  EventEditorSession,
  EventSaveDisposition,
} from "../eventEditor.types";
import type { EventOverlayState } from "../eventOverlay.types";
import { discardConfirmationOf, occurrenceUpdate } from "../utils/occurrenceUpdate";

interface UseEventOccurrenceSaveOptions {
  session: EventEditorSession;
  setSession: Dispatch<SetStateAction<EventEditorSession>>;
  busyRef: RefObject<boolean>;
  activeSourceRef: RefObject<EventOverlayState>;
  onUpdateOccurrence?: (input: UpdateOccurrenceInput) => Promise<SeriesMutationResult>;
  onSeriesSaved?: (startDate: string) => void;
  fail: (
    error: unknown,
    source?: EventOverlayState,
    confirmation?: DiscardConfirmation | null,
  ) => void;
}

export function useEventOccurrenceSave({
  session,
  setSession,
  busyRef,
  activeSourceRef,
  onUpdateOccurrence,
  onSeriesSaved,
  fail,
}: UseEventOccurrenceSaveOptions) {
  function askScope(disposition: EventSaveDisposition): boolean {
    if (!session.values || !session.occurrence || busyRef.current || session.saving) {
      return false;
    }

    try {
      occurrenceUpdate(session, "occurrence");
    } catch (error) {
      fail(error);
      return false;
    }

    setSession((current) => ({ ...current, scopeChoice: disposition, error: "" }));
    return true;
  }

  function cancelScope() {
    setSession((current) =>
      current.saving ? current : { ...current, scopeChoice: null, confirmation: null, error: "" },
    );
  }

  async function saveOccurrence(scope: MutationScope): Promise<boolean> {
    const { values, occurrence, scopeChoice, source } = session;

    if (!values || !occurrence || !onUpdateOccurrence || busyRef.current || session.saving) {
      return false;
    }

    let update: UpdateOccurrenceInput;

    try {
      update = occurrenceUpdate(session, scope);
    } catch (error) {
      fail(error, source);
      return false;
    }

    busyRef.current = true;
    setSession((current) => ({ ...current, saving: true, error: "" }));

    let result: SeriesMutationResult;

    try {
      result = await onUpdateOccurrence(update);
    } catch (error) {
      fail(error, source, discardConfirmationOf(error, update));
      return false;
    } finally {
      busyRef.current = false;
    }

    if (activeSourceRef.current !== source) {
      return false;
    }

    setSession((current) => ({
      ...current,
      occurrence: {
        seriesId: result.createdSeriesId ?? result.seriesId,
        originalStart: result.originalStart,
        revision: result.revision,
        modified: scope === "occurrence" || occurrence.modified,
        recurrence: update.recurrence ?? occurrence.recurrence,
      },
      baseline: current.values,
      scopeChoice: null,
      confirmation: null,
      saving: false,
      error: "",
    }));

    if (scopeChoice === "close") {
      onSeriesSaved?.(values.date);
    }

    return true;
  }

  function discardConfirmation() {
    setSession((current) => (current.confirmation ? { ...current, confirmation: null } : current));
  }

  return { askScope, cancelScope, saveOccurrence, discardConfirmation };
}
