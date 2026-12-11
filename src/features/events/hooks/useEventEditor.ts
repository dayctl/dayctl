import { useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";

import type {
  CalendarEvent,
  CreatedSeries,
  CreateEventInput,
  CreateSeriesInput,
} from "../event.types";
import type { Calendar } from "../../calendars/calendar.types";
import type { EventOverlayState } from "../eventOverlay.types";
import { errorMessage } from "../utils/errorMessage";
import {
  eventToForm,
  formToSubmission,
  moveFormStart,
  type EventFormValues,
} from "../utils/eventForm";
import { initialEditorValues } from "../utils/eventEditorValues";
import { areEventFormValuesEqual } from "../utils/eventFormEquality";
import type { EventSaveDisposition } from "../eventEditor.types";
import { canCreateRecurrence } from "../utils/recurrenceForm";
import { getViewerTimeZone } from "../../../shared/viewerTimeZone";

interface UseEventEditorOptions {
  state: EventOverlayState;
  events: readonly CalendarEvent[];
  busyRef: RefObject<boolean>;
  onSubmit: (input: CreateEventInput, eventId: string | null) => Promise<CalendarEvent>;
  onSaved: (event: CalendarEvent) => void;
  onCreateSeries?: (input: CreateSeriesInput) => Promise<CreatedSeries>;
  onSeriesSaved?: (startDate: string) => void;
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
}: UseEventEditorOptions) {
  const createSession = () => {
    const values = initialEditorValues(state, events, calendars);

    return {
      source: state,
      eventId: state.mode === "edit" ? state.eventId : null,
      seriesId: null as string | null,
      values,
      baseline: values,
      error: "",
      saving: false,
    };
  };
  const [session, setSession] = useState(createSession);
  const activeSourceRef = useRef(state);

  useLayoutEffect(() => {
    activeSourceRef.current = state;
  }, [state]);

  if (session.source !== state) {
    setSession(createSession());
  }

  const dirty =
    session.values !== null &&
    session.baseline !== null &&
    !areEventFormValuesEqual(session.values, session.baseline);

  function change(next: (values: EventFormValues) => EventFormValues) {
    setSession((current) =>
      current.values && !current.seriesId
        ? { ...current, values: next(current.values), error: "" }
        : current,
    );
  }

  function fail(error: unknown, source = session.source) {
    setSession((current) => ({
      ...current,
      ...(current.source === source
        ? { saving: false, error: errorMessage(error, "Unable to save event.") }
        : {}),
    }));
  }

  async function submit(disposition: EventSaveDisposition = "close"): Promise<boolean> {
    if (!session.values || busyRef.current || session.saving) {
      return false;
    }

    if (session.seriesId) {
      setError("A repeating event cannot be changed yet.");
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

    const persistedValues = eventToForm(saved);

    const savedValues =
      persistedValues.allDay && session.values.allDay
        ? {
            ...persistedValues,
            startTime: session.values.startTime,
            endTime: session.values.endTime,
          }
        : persistedValues;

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
    repeatAvailable: Boolean(onCreateSeries) && session.eventId === null,
    seriesSaved: session.seriesId !== null,
    mode: session.eventId ? ("edit" as const) : ("create" as const),
    eventId: session.eventId,
    values: session.values,
    error: session.error,
    saving: session.saving,
    updateField: <K extends keyof EventFormValues>(field: K, value: EventFormValues[K]) =>
      change((values) => ({ ...values, [field]: value })),
    updateStart: (date: string, time: string) =>
      change((values) => moveFormStart(values, date, time)),
    submit,
    dirty,
    setError,
  };
}
