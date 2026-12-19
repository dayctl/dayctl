const ORPHANED =
  "It would discard changes made to single events. Open the event to confirm the change.";

export function describeSaveFailure(reason: unknown, failure: string): string {
  if (typeof reason !== "object" || reason === null || !("code" in reason)) {
    return `${failure} The event is unchanged.`;
  }

  if (reason.code === "EXCEPTIONS_ORPHANED") return `${failure} ${ORPHANED}`;

  return reason.code !== "NATIVE_ERROR" && "message" in reason && typeof reason.message === "string"
    ? `${failure} ${reason.message}`
    : `${failure} The event is unchanged.`;
}
