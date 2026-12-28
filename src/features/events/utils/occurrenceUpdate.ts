import type {
  CalendarEvent,
  MutationScope,
  RecurringOccurrence,
  UpdateOccurrenceInput,
} from "../event.types";
import type { DiscardConfirmation } from "../eventEditor.types";
import type { EventOverlayState } from "../eventOverlay.types";
import { getViewerTimeZone } from "../../../shared/viewerTimeZone";
import { isInstant } from "./eventFormSubmission";
import { formToEvent } from "./eventFormSubmission";
import type { EventFormValues } from "./eventForm";
import { getReminderChange } from "./eventReminders";
import { isRepeatChanged } from "./recurrenceForm";
import { repeatToConfig } from "./recurrenceFormConfig";

export function occurrenceOf(state: EventOverlayState, events: readonly CalendarEvent[]) {
  return state.mode === "edit"
    ? (events.find((item) => item.id === state.eventId)?.occurrence ?? null)
    : null;
}

export function hasErrorCode(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

export function unavailableScopes(
  repeat: EventFormValues["repeat"],
  baseline: EventFormValues["repeat"] | undefined,
) {
  return baseline && isRepeatChanged(repeat, baseline)
    ? { occurrence: "A single event cannot change how the series repeats." }
    : {};
}

export function occurrenceUpdate(
  session: {
    values: EventFormValues | null;
    baseline: EventFormValues | null;
    occurrence: RecurringOccurrence | null;
    confirmation: DiscardConfirmation | null;
  },
  scope: MutationScope,
): UpdateOccurrenceInput {
  const { values, baseline, occurrence } = session;

  if (!values || !baseline || !occurrence) throw new Error("This event cannot be saved.");

  const changed = isRepeatChanged(values.repeat, baseline.repeat);
  const recurrence = changed ? repeatToConfig(values.repeat, values.date) : null;

  if (changed && !recurrence) throw new Error("Choose how the event repeats.");

  const update: UpdateOccurrenceInput = {
    target: {
      seriesId: occurrence.seriesId,
      originalStart: occurrence.originalStart,
      revision: occurrence.revision,
    },
    scope,
    event: formToEvent(values, {
      previous: baseline,
      untitledAllowed: baseline.title === "",
      instantAllowed: isInstant(baseline),
    }),
    timeZone: getViewerTimeZone(),
    recurrence: recurrence ?? undefined,
    reminders: getReminderChange(values, baseline),
  };
  const { confirmation } = session;

  return confirmation && confirmation.request === updateSignature(update)
    ? { ...update, discardConfirmation: confirmation.token }
    : update;
}

export function updateSignature(update: UpdateOccurrenceInput): string {
  return JSON.stringify({ ...update, discardConfirmation: undefined });
}

export function discardConfirmationOf(
  error: unknown,
  update: UpdateOccurrenceInput,
): DiscardConfirmation | null {
  return hasErrorCode(error, "EXCEPTIONS_ORPHANED") &&
    typeof error === "object" &&
    error !== null &&
    "detail" in error &&
    typeof error.detail === "string"
    ? { token: error.detail, request: updateSignature(update) }
    : null;
}
