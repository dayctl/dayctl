import type { EventHintCandidate } from "./collectEventHintCandidates";
import { createEventHintLabels } from "./eventHintLabels";

export interface EventHintTarget extends EventHintCandidate {
  label: string;
}

export interface EventHintSession {
  targets: readonly EventHintTarget[];
  prefix: string;
}

export function createEventHintSession(
  candidates: readonly EventHintCandidate[],
): EventHintSession {
  const labels = createEventHintLabels(candidates.length);

  return {
    targets: candidates.map((candidate, index) => ({ ...candidate, label: labels[index] })),
    prefix: "",
  };
}

export function candidatesMatch(
  targets: readonly EventHintTarget[],
  candidates: readonly EventHintCandidate[],
): boolean {
  return (
    targets.length === candidates.length &&
    targets.every(
      (target, index) =>
        target.eventId === candidates[index]?.eventId && target.date === candidates[index]?.date,
    )
  );
}
