import { useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";

import type {
  CalendarEvent,
  CreatedSeries,
  CreateEventInput,
  CreateSeriesInput,
  SeriesMutationResult,
  UpdateOccurrenceInput,
} from "../event.types";
import type { Calendar } from "../../calendars/calendar.types";
import type { EventOverlayState } from "../eventOverlay.types";
import { errorMessage } from "../utils/errorMessage";
import {
  persistedFormValues,
  formToSubmission,
  moveFormStart,
  type EventFormValues,
} from "../utils/eventForm";
import { createEditorSession } from "../utils/eventEditorValues";
import { areEventFormValuesEqual } from "../utils/eventFormEquality";
import type {
  DiscardConfirmation,
  EventEditorSession,
  EventSaveDisposition,
} from "../eventEditor.types";
import { canCreateRecurrence } from "../utils/recurrenceForm";
import { unavailableScopes } from "../utils/occurrenceUpdate";
import { useEventOccurrenceSave } from "./useEventOccurrenceSave";
import { getViewerTimeZone } from "../../../shared/viewerTimeZone";

interface UseEventEditorOptions {
  state: EventOverlayState;
  events: readonly CalendarEvent[];
  busyRef: RefObject<boolean>;
  onSubmit: (input: CreateEventInput, eventId: string | null) => Promise<CalendarEvent>;
  onSaved: (event: CalendarEvent) => void;
  onCreateSeries?: (input: CreateSeriesInput) => Promise<CreatedSeries>;
  onSeriesSaved?: (startDate: string) => void;
  onUpdateOccurrence?: (input: UpdateOccurrenceInput) => Promise<SeriesMutationResult>;
  calendars: readonly Calendar[];
}

export function useEventEditor({
  state,
  events,
  busyRef,
  onSubmit,
  calendars,
  onSaved,
  onCreateSeries,
  onSeriesSaved,
  onUpdateOccurrence,
}: UseEventEditorOptions) {
  const createSession = () => createEditorSession(state, events, calendars);
  const [session, setSession] = useState<EventEditorSession>(createSession);
  const activeSourceRef = useRef(state);

  useLayoutEffect(() => {
    activeSourceRef.current = state;
  }, [state]);

  if (session.source !== state) {
    setSession(createSession());
  }

  const occurrenceSave = useEventOccurrenceSave({
    session,
    setSession,
    busyRef,
    activeSourceRef,
    onUpdateOccurrence,
    onSeriesSaved,
    fail,
  });

  const dirty =
    session.values !== null &&
    session.baseline !== null &&
    !areEventFormValuesEqual(session.values, session.baseline);

  function change(next: (values: EventFormValues) => EventFormValues) {
    setSession((current) =>
      current.values && !current.seriesId
        ? { ...current, values: next(current.values), confirmation: null, error: "" }
        : current,
    );
  }

  function fail(
    error: unknown,
    source = session.source,
    confirmation?: DiscardConfirmation | null,
  ) {
    setSession((current) => ({
      ...current,
      ...(current.source === source
        ? {
            saving: false,
            confirmation: confirmation ?? null,
            error: errorMessage(error, "Unable to save event."),
          }
        : {}),
    }));
  }

  async function submit(disposition: EventSaveDisposition = "close"): Promise<boolean> {
    if (
      !session.values ||
      session.seriesId ||
      session.occurrence ||
      busyRef.current ||
      session.saving
    ) {
      return false;
    }

    const source = session.source;
    let submission: ReturnType<typeof formToSubmission>;

    try {
      const calendar = calendars.find((item) => item.id === session.values?.calendarId);
      const seriesAllowed =
        Boolean(onCreateSeries) && !session.eventId && canCreateRecurrence(calendar);

      submission = formToSubmission(session.values, getViewerTimeZone(), seriesAllowed);
    } catch (error) {
      fail(error, source);
      return false;
    }

    busyRef.current = true;

    setSession((current) => ({
      ...current,
      saving: true,
      error: "",
    }));

    let saved: CalendarEvent | null = null;
    let createdSeries: CreatedSeries | null = null;

    try {
      if (submission.series && onCreateSeries) {
        createdSeries = await onCreateSeries(submission.series);
      } else {
        saved = await onSubmit(submission.input, session.eventId);
      }
    } catch (error) {
      fail(error, source);
      return false;
    } finally {
      busyRef.current = false;
    }

    if (activeSourceRef.current !== source) {
      return false;
    }

    if (createdSeries) {
      const { seriesId } = createdSeries;

      setSession((current) => ({
        ...current,
        seriesId,
        baseline: current.values,
        saving: false,
        error: "",
      }));

      if (disposition === "close") {
        onSeriesSaved?.(session.values.date);
      }

      return true;
    }

    if (!saved) {
      return false;
    }

    const savedValues = persistedFormValues(saved, session.values);

    setSession((current) => ({
      ...current,
      eventId: saved.id,
      values: savedValues,
      baseline: savedValues,
      saving: false,
      error: "",
    }));

    if (disposition === "close") {
      onSaved(saved);
    }

    return true;
  }

  function setError(message: string) {
    setSession((current) => ({
      ...current,
      error: message,
    }));
  }

  return {
    calendars,
    repeatAvailable:
      (Boolean(onCreateSeries) && session.eventId === null) ||
      (session.occurrence !== null && Boolean(onUpdateOccurrence)),
    occurrence: session.occurrence,
    scopeChoice: session.scopeChoice,
    orphaned: session.confirmation !== null,
    unavailableScopes: session.values
      ? unavailableScopes(session.values.repeat, session.baseline?.repeat)
      : {},
    ...occurrenceSave,
    seriesSaved: session.seriesId !== null,
    mode: session.eventId ? ("edit" as const) : ("create" as const),
    eventId: session.eventId,
    values: session.values,
    error: session.error,
    saving: session.saving,
    updateField: <K extends keyof EventFormValues>(field: K, value: EventFormValues[K]) =>
      change((values) => ({ ...values, [field]: value })),
    updateStart: (date: string, time: string) =>
      change((values) => {
        const moved = moveFormStart(values, date, time);

        return session.occurrence ? { ...moved, repeat: values.repeat } : moved;
      }),
    submit,
    dirty,
    setError,
  };
}
