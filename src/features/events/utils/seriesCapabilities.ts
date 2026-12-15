import type { Calendar } from "../../calendars/calendar.types";
import { getDateKey } from "../../../shared/calendarDate";
import type { CalendarEvent, CreateEventInput, RecurringOccurrence } from "../event.types";

const SERIES_ONLY = "Wait until Google has this series. Only all events can be changed now.";
const UNSENT = "Wait until Google has this series to split it.";
const GOOGLE_FOLLOWING = "Changing this and following events is temporarily unavailable.";

export function scopeRestrictions(
  occurrence: RecurringOccurrence | null | undefined,
  google = false,
) {
  if (!occurrence) return {};
  const pending = !occurrence.pending
    ? {}
    : occurrence.seriesOnly
      ? { occurrence: SERIES_ONLY, following: SERIES_ONLY }
      : { following: UNSENT };
  return google ? { ...pending, following: GOOGLE_FOLLOWING } : pending;
}

export function rescheduleRestrictions(
  before: CalendarEvent,
  input: CreateEventInput,
  google: boolean,
) {
  const unavailable = scopeRestrictions(before.occurrence, google);
  if (!google) return unavailable;

  if (Boolean(input.allDay) !== Boolean(before.allDay)) {
    const kind = "A series stays all-day or timed. Change this event only.";
    return { following: kind, series: kind, ...unavailable };
  }

  const day = (value: string) => (before.allDay ? value : getDateKey(new Date(value)));
  return day(input.startsAt) === day(before.startsAt)
    ? unavailable
    : { series: "A series keeps its days. Change the date for this event only.", ...unavailable };
}

export function googleRepeat(
  source: Calendar["source"] | undefined,
  eventId: string | null,
  occurrence: RecurringOccurrence | null,
) {
  const google = source === "google";
  const locked = google && occurrence !== null && !occurrence.recurrence;

  return {
    convertible: google && eventId !== null && occurrence === null,
    locked,
    note: locked ? "This repeat pattern can only be changed in Google Calendar." : undefined,
  };
}
