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
