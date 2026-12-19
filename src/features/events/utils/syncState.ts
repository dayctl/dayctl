import type { CalendarEvent, EventSyncState } from "../event.types";

export const SYNC_STATE_LABELS: Record<EventSyncState, string> = {
  pending: "Waiting to sync",
  syncing: "Syncing",
  failed: "Not synced",
  conflict: "Sync conflict",
};

export function syncStateSuffix(event: CalendarEvent): string {
  return event.syncState ? `, ${SYNC_STATE_LABELS[event.syncState].toLowerCase()}` : "";
}

const RECOVERY = {
  failed: "Choose another calendar, or use Sync now in Settings → Accounts.",
  conflict: "Resolve it in Settings → Accounts.",
};

export function describeSync(
  state: EventSyncState,
  calendars: readonly { id: string; name: string }[],
  movingTo?: string,
): string {
  if (!movingTo) return SYNC_STATE_LABELS[state];

  const name = calendars.find((calendar) => calendar.id === movingTo)?.name ?? "another calendar";
  const next = state === "failed" || state === "conflict" ? ` ${RECOVERY[state]}` : "";

  return `Move to ${name} not finished. ${SYNC_STATE_LABELS[state]}.${next}`;
}
