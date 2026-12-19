import type { ConflictResolution, SyncConflict } from "./account.types";

export function choiceLabel(choice: ConflictResolution): string {
  switch (choice) {
    case "keepLocal":
      return "Keep my version";
    case "useRemote":
      return "Use remote version";
    case "keepBoth":
      return "Keep both";
    case "retry":
      return "Retry resolution";
  }
}

export function seriesText({ seriesScope, partlyApplied }: SyncConflict): string {
  const affected =
    seriesScope === "following" ? "this and all following events" : "all events in the series";
  const copy = "It cannot be kept as a separate copy.";
  return partlyApplied
    ? `This change is for ${affected} and is only partly applied: the new series already exists in the provider. ${copy}`
    : `This change is for ${affected}. ${copy}`;
}

export function confirmationText(
  resolution: ConflictResolution,
  { seriesScope, partlyApplied }: SyncConflict,
): string {
  if (seriesScope && resolution === "keepLocal") {
    return partlyApplied
      ? "This finishes the change using the series as it is now. Events already changed in the new series stay as they are."
      : "This applies your change to the series as it is now.";
  }
  if (partlyApplied && resolution === "useRemote") {
    return "This drops the rest of your change. What already reached the provider is not undone, so check for a duplicate series there.";
  }
  switch (resolution) {
    case "keepLocal":
      return "This sends your version using the latest revision.";
    case "useRemote":
      return "This replaces your pending local version with the remote version.";
    case "keepBoth":
      return "This keeps the remote event and creates a separate copy of your version.";
    case "retry":
      return "This retries the already queued resolution without creating another event.";
  }
}
