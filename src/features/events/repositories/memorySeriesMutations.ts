import type {
  CreateEventInput,
  DeleteOccurrenceInput,
  OccurrenceTarget,
  SeriesMutationResult,
  UpdateOccurrenceInput,
} from "../event.types";
import { addCalendarDays, calendarDaysBetween } from "../utils/eventDate";
import { getDateKey } from "../../../shared/calendarDate";
import { firstDay, originalStartOf } from "./memorySeries";
import type { MemorySeries } from "./memorySeries";

type SeriesStore = Map<string, MemorySeries>;

const dayOf = (event: CreateEventInput) =>
  event.allDay ? event.startsAt : getDateKey(new Date(event.startsAt));

function shiftEvent(event: CreateEventInput, days: number): CreateEventInput {
  if (event.allDay) {
    return {
      ...event,
      startsAt: addCalendarDays(event.startsAt, days),
      endsAt: addCalendarDays(event.endsAt, days),
    };
  }

  const move = (iso: string) => {
    const moved = new Date(iso);
    moved.setDate(moved.getDate() + days);

    return moved.toISOString();
  };

  return { ...event, startsAt: move(event.startsAt), endsAt: move(event.endsAt) };
}

function stale(message: string) {
  return Object.assign(new Error(message), { code: "OCCURRENCE_STALE" });
}

function find(store: SeriesStore, target: OccurrenceTarget): MemorySeries {
  const series = store.get(target.seriesId);

  if (!series) throw stale("This occurrence no longer exists. Refresh the calendar.");
  if (String(series.revision) !== target.revision) {
    throw stale("This repeating event changed. Refresh the calendar.");
  }

  return series;
}

function originalDay(originalStart: string): string {
  const key = originalStart.slice(0, 8);

  return `${key.slice(0, 4)}-${key.slice(4, 6)}-${key.slice(6)}`;
}

function result(
  series: MemorySeries,
  originalStart: string,
  createdSeriesId?: string,
): SeriesMutationResult {
  series.revision += 1;

  return {
    seriesId: series.id,
    createdSeriesId,
    deleted: false,
    removedExceptions: 0,
    revision: String(series.revision),
    originalStart,
  };
}

function endBefore(series: MemorySeries, day: string) {
  series.input = {
    ...series.input,
    recurrence: {
      ...series.input.recurrence,
      end: { kind: "onDate", date: addCalendarDays(day, -1) },
    },
  };
}

function reanchor(series: MemorySeries, edit: UpdateOccurrenceInput, effectiveDay: string) {
  const shift = calendarDaysBetween(effectiveDay, firstDay(series));
  const moved = shiftEvent(edit.event, shift);

  series.input = {
    ...series.input,
    event: { ...moved, calendarId: series.input.event.calendarId },
    recurrence: edit.recurrence ?? series.input.recurrence,
    reminders: edit.reminders ?? series.input.reminders,
  };
  if (calendarDaysBetween(effectiveDay, dayOf(edit.event)) !== 0) series.exceptions.clear();
}

export function updatePreviewOccurrence(
  store: SeriesStore,
  edit: UpdateOccurrenceInput,
): SeriesMutationResult {
  const series = find(store, edit.target);
  const { originalStart } = edit.target;
  const day = originalDay(originalStart);
  const changed = series.exceptions.get(originalStart);
  const effectiveDay = changed ? dayOf(changed) : day;

  if (edit.scope === "occurrence") {
    series.exceptions.set(originalStart, {
      ...edit.event,
      reminders:
        edit.reminders?.minutes ?? (changed ? changed.reminders : series.input.reminders?.minutes),
    });

    return result(series, originalStart);
  }

  if (edit.scope === "following" && day !== firstDay(series)) {
    const created: MemorySeries = {
      id: crypto.randomUUID(),
      revision: 0,
      input: {
        ...series.input,
        event: { ...edit.event, calendarId: series.input.event.calendarId },
        recurrence: edit.recurrence ?? series.input.recurrence,
        reminders: edit.reminders ?? series.input.reminders,
      },
      exceptions: new Map([...series.exceptions].filter(([key]) => key > originalStart)),
    };

    endBefore(series, day);
    series.exceptions = new Map([...series.exceptions].filter(([key]) => key < originalStart));
    store.set(created.id, created);
    series.revision += 1;

    return result(created, originalStartOf(created, dayOf(edit.event)), created.id);
  }

  reanchor(series, edit, effectiveDay);

  return result(series, originalStartOf(series, dayOf(edit.event)));
}

export function removePreviewOccurrence(
  store: SeriesStore,
  removal: DeleteOccurrenceInput,
): SeriesMutationResult {
  const series = find(store, removal.target);
  const { originalStart } = removal.target;
  const day = originalDay(originalStart);

  if (removal.scope === "occurrence") {
    series.exceptions.set(originalStart, null);

    return result(series, originalStart);
  }

  if (removal.scope === "following" && day !== firstDay(series)) {
    endBefore(series, day);
    series.exceptions = new Map([...series.exceptions].filter(([key]) => key < originalStart));

    return result(series, originalStart);
  }

  store.delete(series.id);

  return {
    seriesId: series.id,
    deleted: true,
    removedExceptions: 0,
    revision: "",
    originalStart: "",
  };
}
