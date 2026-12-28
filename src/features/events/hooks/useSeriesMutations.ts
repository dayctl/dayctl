import { useCallback } from "react";

import type {
  CreateSeriesInput,
  DeleteOccurrenceInput,
  UpdateOccurrenceInput,
} from "../event.types";
import type { EventRepository } from "../repositories/eventRepository";

export function useSeriesMutations(
  repository: EventRepository,
  enqueue: <T>(operation: () => Promise<T>) => Promise<T>,
  refresh: () => void,
) {
  const createSeries = useCallback(
    (input: CreateSeriesInput) =>
      enqueue(async () => {
        if (!repository.createSeries) {
          throw new Error("Repeating events are not available here.");
        }

        const created = await repository.createSeries(input);
        refresh();
        return created;
      }),
    [enqueue, repository, refresh],
  );

  const repeatEvent = useCallback(
    (id: string, input: CreateSeriesInput) =>
      enqueue(async () => {
        if (!repository.repeatEvent) {
          throw new Error("Repeating events are not available here.");
        }

        const created = await repository.repeatEvent(id, input);
        refresh();
        return created;
      }),
    [enqueue, repository, refresh],
  );

  const updateOccurrence = useCallback(
    (input: UpdateOccurrenceInput) =>
      enqueue(async () => {
        if (!repository.updateOccurrence) {
          throw new Error("Repeating events are not available here.");
        }

        const result = await repository.updateOccurrence(input);
        refresh();
        return result;
      }),
    [enqueue, repository, refresh],
  );

  const deleteOccurrence = useCallback(
    (input: DeleteOccurrenceInput) =>
      enqueue(async () => {
        if (!repository.deleteOccurrence) {
          throw new Error("Repeating events are not available here.");
        }

        const result = await repository.deleteOccurrence(input);
        refresh();
        return result;
      }),
    [enqueue, repository, refresh],
  );

  return {
    createSeries: repository.createSeries ? createSeries : undefined,
    repeatEvent: repository.repeatEvent ? repeatEvent : undefined,
    updateOccurrence: repository.updateOccurrence ? updateOccurrence : undefined,
    deleteOccurrence: repository.deleteOccurrence ? deleteOccurrence : undefined,
  };
}
