import { useLayoutEffect, useRef, useState } from "react";
import type {
  DiscardConfirmation,
  EventEditorErrorField,
  EventEditorSession,
  UseEventEditorOptions,
} from "../eventEditor.types";
import { errorMessage } from "../utils/errorMessage";
import { moveFormStart } from "../utils/eventForm";
import type { EventFormValues } from "../utils/eventForm";
import { createEditorSession } from "../utils/eventEditorValues";
import { toggleAllDay } from "../utils/eventReminders";
import { areEventFormValuesEqual } from "../utils/eventFormEquality";
import { unavailableScopes } from "../utils/occurrenceUpdate";
import { isProviderSource, providerRepeat, scopeRestrictions } from "../utils/seriesCapabilities";
import { useEventOccurrenceSave } from "./useEventOccurrenceSave";
import { useEventEditorSubmit } from "./useEventEditorSubmit";

export function useEventEditor({
  state,
  events,
  busyRef,
  onSubmit,
  calendars,
  onSaved,
  onCreateSeries,
  onRepeatEvent,
  onSeriesSaved,
  onUpdateOccurrence,
  reminderDefaults,
}: UseEventEditorOptions) {
  const createSession = () => createEditorSession(state, events, calendars, reminderDefaults);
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

  const source = calendars?.find((item) => item.id === session.values?.calendarId)?.source;
  const titleRequired =
    !session.eventId || (!isProviderSource(source) && session.baseline?.title !== "");

  const repeat = providerRepeat(source, session.eventId, session.occurrence);
  const convertible = repeat.convertible && Boolean(onRepeatEvent);

  const submit = useEventEditorSubmit({
    session,
    setSession,
    busyRef,
    activeSourceRef,
    calendars,
    convertible,
    titleRequired,
    onSubmit,
    onSaved,
    onCreateSeries,
    onRepeatEvent,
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
    errorField: EventEditorErrorField = "form",
  ) {
    setSession((current) => ({
      ...current,
      ...(current.source === source
        ? {
            saving: false,
            confirmation: confirmation ?? null,
            error: errorMessage(error, "Unable to save event."),
            errorField,
          }
        : {}),
    }));
  }

  function setError(message: string) {
    setSession((current) => ({
      ...current,
      error: message,
      errorField: "form",
    }));
  }

  return {
    calendars,
    repeatAvailable:
      (Boolean(onCreateSeries) && session.eventId === null) ||
      convertible ||
      (session.occurrence !== null && !repeat.locked && Boolean(onUpdateOccurrence)),
    repeatNote: repeat.note,
    occurrence: session.occurrence,
    scopeChoice: session.scopeChoice,
    orphaned: session.confirmation !== null,
    unavailableScopes: {
      ...(session.values && unavailableScopes(session.values.repeat, session.baseline?.repeat)),
      ...scopeRestrictions(session.occurrence, isProviderSource(source)),
    },
    ...occurrenceSave,
    seriesSaved: session.seriesId !== null,
    mode: session.eventId ? ("edit" as const) : ("create" as const),
    originCalendarId: session.baseline?.calendarId ?? null,
    repeats: session.occurrence !== null || (session.baseline?.repeat.preset ?? "none") !== "none",
    eventId: session.eventId,
    values: session.values,
    titleRequired,
    error: session.error,
    errorField: session.errorField ?? "form",
    saving: session.saving,
    updateField: <K extends keyof EventFormValues>(field: K, value: EventFormValues[K]) =>
      change((values) => ({
        ...values,
        [field]: value,
        remindersSynced: field !== "reminders" && values.remindersSynced,
      })),
    toggleAllDay: () =>
      change((values) => toggleAllDay(values, session.eventId === null ? reminderDefaults : null)),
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
