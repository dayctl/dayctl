import type { CalendarEvent } from "../event.types";
import { parseTaskItemId } from "./taskItem";

const OCCURRENCE_ID = /^[0-9a-f-]{36}\/\d{8}(?:T\d{6})?$/;

export function isOccurrenceId(id: string): boolean {
  return OCCURRENCE_ID.test(id);
}

export function isRecurringOccurrence(event: CalendarEvent): boolean {
  return event.occurrence !== undefined;
}

export function assertSingleEventId(id: string): void {
  if (isOccurrenceId(id)) {
    throw new Error("A repeating event must be changed with a scope.");
  }
  if (parseTaskItemId(id)) {
    throw new Error("A task is not an event.");
  }
}
