import type { RecurringOccurrence } from "../event.types";
import { describeRecurrence } from "./recurrenceDescription";

export function describeOccurrence({
  modified,
  originalStart,
  recurrence,
}: RecurringOccurrence): string {
  const day = originalStart.slice(0, 8).replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3");

  const description = recurrence && describeRecurrence(recurrence, day);

  if (!description) {
    return modified ? "Repeating event, changed occurrence" : "Repeating event";
  }

  return modified ? `${description}. Changed occurrence` : description;
}
