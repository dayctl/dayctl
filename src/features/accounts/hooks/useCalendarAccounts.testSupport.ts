import { vi } from "vitest";
import type { CalendarAccount, CalendarSyncReport } from "../account.types";
import type { AccountRepository } from "../accountRepository";

export const account: CalendarAccount = {
  id: "account-one",
  provider: "google",
  email: "one@example.com",
  displayName: null,
  status: "connected",
  lastSyncedAt: null,
  syncError: null,
  pendingCount: 0,
  conflictCount: 0,
};

export function makeReport(outcome: CalendarSyncReport["outcome"]): CalendarSyncReport {
  return {
    outcome,
    accountsProcessed: 1,
    statuses: [],
    changed: false,
    sqliteCommitted: true,
    inserted: 0,
    updated: 0,
    deleted: 0,
    fullSyncs: 0,
    incrementalSyncs: 1,
    successfulCalendars: 1,
    deferredCalendars: 0,
  };
}

export function makeRepository() {
  const list = vi.fn<() => Promise<CalendarAccount[]>>().mockResolvedValue([account]);
  const subscribe = vi
    .fn<(onChange: () => void) => Promise<() => void>>()
    .mockResolvedValue(() => undefined);
  const disconnect = vi
    .fn<(id: string, operationId: string) => Promise<boolean>>()
    .mockResolvedValue(true);
  const cancelDisconnect = vi
    .fn<(operationId: string) => Promise<boolean>>()
    .mockResolvedValue(true);
  const synchronize = vi
    .fn<(id: string) => Promise<CalendarSyncReport>>()
    .mockResolvedValue(makeReport("successful"));
  const repository: AccountRepository = {
    list,
    setupStatus: vi.fn().mockResolvedValue({ configured: true, message: "" }),
    providerInfo: vi.fn().mockResolvedValue([]),
    connectGoogle: vi.fn().mockResolvedValue(account),
    connectCalDav: vi.fn().mockResolvedValue(account),
    connectOutlook: vi.fn().mockResolvedValue(account),
    subscribeCalendar: vi.fn().mockResolvedValue(account),
    reconnect: vi.fn().mockResolvedValue(account),
    cancelGoogle: vi.fn().mockResolvedValue(undefined),
    disconnect,
    cancelDisconnect,
    subscribeDisconnect: vi.fn().mockResolvedValue(() => undefined),
    synchronize,
    subscribe,
  };
  return { repository, list, subscribe, disconnect, cancelDisconnect, synchronize };
}
