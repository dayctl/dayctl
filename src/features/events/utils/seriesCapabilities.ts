import type { Calendar } from "../../calendars/calendar.types";
import { getDateKey } from "../../../shared/calendarDate";
import type { CalendarEvent, CreateEventInput, RecurringOccurrence } from "../event.types";

const SERIES_ONLY = "Wait until the server has this series. Only all events can be changed now.";
const UNSENT = "Wait until the server has this series to split it.";
const PROVIDER_FOLLOWING = "Changing this and following events is temporarily unavailable.";

export function isProviderSource(source: Calendar["source"] | undefined) {
  return source === "google" || source === "caldav";
}

export function scopeRestrictions(
  occurrence: RecurringOccurrence | null | undefined,
  provider = false,
) {
  if (!occurrence) return {};
  const pending = !occurrence.pending
    ? {}
    : occurrence.seriesOnly
      ? { occurrence: SERIES_ONLY, following: SERIES_ONLY }
      : { following: UNSENT };
  return provider ? { ...pending, following: PROVIDER_FOLLOWING } : pending;
}

export function rescheduleRestrictions(
  before: CalendarEvent,
  input: CreateEventInput,
  provider: boolean,
) {
  const unavailable = scopeRestrictions(before.occurrence, provider);
  if (!provider) return unavailable;

  if (Boolean(input.allDay) !== Boolean(before.allDay)) {
    const kind = "A series stays all-day or timed. Change this event only.";
    return { following: kind, series: kind, ...unavailable };
  }

  const day = (value: string) => (before.allDay ? value : getDateKey(new Date(value)));
  return day(input.startsAt) === day(before.startsAt)
    ? unavailable
    : { series: "A series keeps its days. Change the date for this event only.", ...unavailable };
}

export function providerRepeat(
  source: Calendar["source"] | undefined,
  eventId: string | null,
  occurrence: RecurringOccurrence | null,
) {
  const provider = isProviderSource(source);
  const locked = provider && occurrence !== null && !occurrence.recurrence;
  const elsewhere = source === "google" ? "Google Calendar" : "another calendar app";

  return {
    convertible: provider && eventId !== null && occurrence === null,
    locked,
    note: locked ? `This repeat pattern can only be changed in ${elsewhere}.` : undefined,
  };
}
