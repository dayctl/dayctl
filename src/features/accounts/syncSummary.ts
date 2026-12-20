import type { AccountOperation, CalendarAccount } from "./account.types";

export type SyncState = "action" | "syncing" | "offline" | "pending" | "synced";

export interface SyncSummary {
  state: SyncState;
  label: string;
}

export function getSyncSummary(
  accounts: readonly CalendarAccount[],
  operation: AccountOperation | null,
): SyncSummary | null {
  if (!accounts.length) return null;

  const needsAction = accounts.some(
    (account) =>
      account.status === "revoked" ||
      account.status === "attention" ||
      account.conflictCount > 0 ||
      Boolean(account.failedChangeCount) ||
      (account.status !== "offline" && Boolean(account.syncError)),
  );
  if (needsAction) return { state: "action", label: "Action required" };
  if (operation?.kind === "sync") return { state: "syncing", label: "Syncing…" };
  if (accounts.some((account) => account.status === "offline")) {
    return { state: "offline", label: "Offline" };
  }

  const pending = accounts.reduce((total, account) => total + account.pendingCount, 0);
  if (pending > 0) {
    return {
      state: "pending",
      label: `${pending} pending ${pending === 1 ? "change" : "changes"}`,
    };
  }
  if (accounts.some((account) => !account.lastSyncedAt)) return null;

  return { state: "synced", label: "Synced" };
}
