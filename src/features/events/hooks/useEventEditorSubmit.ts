import type { Dispatch, RefObject, SetStateAction } from "react";

import type { CalendarEvent, CreatedSeries } from "../event.types";
import type {
  DiscardConfirmation,
  EventEditorErrorField,
  EventEditorSession,
  EventSaveDisposition,
  UseEventEditorOptions,
} from "../eventEditor.types";
import type { EventOverlayState } from "../eventOverlay.types";
import { persistedFormValues } from "../utils/eventForm";
import { isInstant } from "../utils/eventFormSubmission";
import { formToSubmission } from "../utils/eventFormSubmission";
import { RepeatError } from "../utils/eventFormSubmission";
import { canCreateRecurrence } from "../utils/recurrenceForm";
import { getViewerTimeZone } from "../../../shared/viewerTimeZone";
import { EventFieldValidationError } from "../utils/eventValidation";
import { getWritableCalendarIds } from "../utils/eventPermissions";
import { getReminderChange } from "../utils/eventReminders";

type SubmitOptions = Pick<
  UseEventEditorOptions,
  | "busyRef"
  | "calendars"
  | "onSubmit"
  | "onSaved"
  | "onCreateSeries"
  | "onRepeatEvent"
  | "onSeriesSaved"
> & {
  session: EventEditorSession;
  setSession: Dispatch<SetStateAction<EventEditorSession>>;
  activeSourceRef: RefObject<EventOverlayState>;
  convertible: boolean;
  titleRequired: boolean;
  fail: (
    error: unknown,
    source?: EventOverlayState,
    confirmation?: DiscardConfirmation | null,
    errorField?: EventEditorErrorField,
  ) => void;
};

export function useEventEditorSubmit({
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
}: SubmitOptions) {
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
      const unwritable =
        calendars.length > 0 && !getWritableCalendarIds(calendars).has(session.values.calendarId);
      if (!session.eventId && unwritable) {
        throw new Error("Choose a calendar you can write to.");
      }
      const calendar = calendars.find((item) => item.id === session.values?.calendarId);
      const seriesAllowed =
        (session.eventId ? convertible : Boolean(onCreateSeries)) && canCreateRecurrence(calendar);

      submission = formToSubmission(session.values, getViewerTimeZone(), seriesAllowed, {
        untitledAllowed: !titleRequired,
        instantAllowed: isInstant(session.baseline),
        previous: session.baseline ?? undefined,
      });
    } catch (error) {
      const field =
        error instanceof RepeatError
          ? "repeat"
          : error instanceof EventFieldValidationError
            ? error.field
            : "form";
      fail(error, source, null, field);
      return false;
    }

    const reminders = getReminderChange(session.values, session.eventId ? session.baseline : null);

    busyRef.current = true;

    setSession((current) => ({
      ...current,
      saving: true,
      error: "",
    }));

    let saved: CalendarEvent | null = null;
    let createdSeries: CreatedSeries | null = null;

    try {
      if (submission.series && session.eventId && onRepeatEvent) {
        createdSeries = await onRepeatEvent(session.eventId, {
          ...submission.series,
          reminders,
        });
      } else if (submission.series && onCreateSeries) {
        createdSeries = await onCreateSeries({ ...submission.series, reminders });
      } else {
        saved = await onSubmit(submission.input, session.eventId, reminders);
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

  return submit;
}
