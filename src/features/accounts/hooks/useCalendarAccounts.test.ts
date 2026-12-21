import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import type { CalendarAccount, CalendarSyncReport } from "../account.types";
import type { AccountRepository } from "../accountRepository";
import { useCalendarAccounts } from "./useCalendarAccounts";

const account: CalendarAccount = {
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

function makeReport(outcome: CalendarSyncReport["outcome"]): CalendarSyncReport {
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

function makeRepository() {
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

it("registers the status subscription before loading accounts and refreshes on changes", async () => {
  const { repository, list, subscribe } = makeRepository();
  let notify: (() => void) | undefined;
  subscribe.mockImplementation((onChange) => {
    notify = onChange;
    return Promise.resolve(() => undefined);
  });
  const { result } = renderHook(() => useCalendarAccounts(repository));

  await waitFor(() => expect(result.current.accounts).toEqual([account]));
  expect(subscribe.mock.calls).toHaveLength(1);
  expect(list.mock.calls).toHaveLength(1);

  list.mockResolvedValueOnce([{ ...account, status: "offline" }]);
  act(() => notify?.());
  await waitFor(() => expect(result.current.accounts[0]?.status).toBe("offline"));
});

it("treats deferred and coalesced sync outcomes as pending, not successful or failed", async () => {
  const { repository, synchronize } = makeRepository();
  synchronize.mockResolvedValue(makeReport("coalesced"));
  const { result } = renderHook(() => useCalendarAccounts(repository));
  await waitFor(() => expect(result.current.loading).toBe(false));

  await act(async () => {
    expect(await result.current.synchronize(account.id)).toBe(true);
  });

  expect(result.current.notice).toBe("Synchronization queued.");
  expect(result.current.operationError).toBeNull();
});

it("keeps operation errors separate from successful account refreshes", async () => {
  const { repository, disconnect } = makeRepository();
  disconnect.mockRejectedValue(new Error("Pending changes remain."));
  const { result } = renderHook(() => useCalendarAccounts(repository));
  await waitFor(() => expect(result.current.loading).toBe(false));

  await act(async () => {
    expect(await result.current.disconnect(account.id)).toBe(false);
  });
  await waitFor(() => expect(result.current.operationError).toContain("Pending changes"));

  await act(async () => result.current.refresh());
  expect(result.current.operationError).toContain("Pending changes");
  expect(result.current.accounts).toEqual([account]);
});

it("cancels disconnect through native state while waiting for completion", async () => {
  const { repository, disconnect, cancelDisconnect } = makeRepository();
  disconnect.mockReturnValue(new Promise<boolean>(() => undefined));
  const { result } = renderHook(() => useCalendarAccounts(repository));
  await waitFor(() => expect(result.current.loading).toBe(false));

  act(() => void result.current.disconnect(account.id));
  const operation = result.current.operation;
  expect(operation?.kind).toBe("disconnect");
  if (operation?.kind !== "disconnect") throw new Error("Disconnect did not start.");

  await act(async () => {
    expect(await result.current.cancelDisconnect()).toBe(true);
  });
  expect(cancelDisconnect).toHaveBeenCalledWith(operation.operationId);
});

it("refreshes the last successful synchronization timestamp", async () => {
  const { repository, list, subscribe } = makeRepository();
  let notify: (() => void) | undefined;

  subscribe.mockImplementation((onChange) => {
    notify = onChange;
    return Promise.resolve(() => undefined);
  });

  const { result } = renderHook(() => useCalendarAccounts(repository));

  await waitFor(() => expect(result.current.loading).toBe(false));

  const lastSyncedAt = "2026-12-07T18:45:00.000Z";

  list.mockResolvedValue([{ ...account, lastSyncedAt }]);

  act(() => notify?.());

  await waitFor(() => expect(result.current.accounts[0]?.lastSyncedAt).toBe(lastSyncedAt));
});

it("accepts successful synchronization without event changes", async () => {
  const { repository, synchronize } = makeRepository();

  synchronize.mockResolvedValue(makeReport("successful"));

  const { result } = renderHook(() => useCalendarAccounts(repository));

  await waitFor(() => expect(result.current.loading).toBe(false));

  await act(async () => {
    expect(await result.current.synchronize(account.id)).toBe(true);
  });

  expect(result.current.operation).toBeNull();
  expect(result.current.operationError).toBeNull();
  expect(result.current.notice).toBeNull();
});

it("prevents overlapping account operations", async () => {
  const { repository, synchronize, disconnect } = makeRepository();

  let finishSync: (report: CalendarSyncReport) => void = () => undefined;

  synchronize.mockImplementation(
    () =>
      new Promise<CalendarSyncReport>((resolve) => {
        finishSync = resolve;
      }),
  );

  const { result } = renderHook(() => useCalendarAccounts(repository));

  await waitFor(() => expect(result.current.loading).toBe(false));

  let pending: Promise<boolean> | undefined;

  act(() => {
    pending = result.current.synchronize(account.id);
  });

  expect(result.current.operation).toEqual({
    kind: "sync",
    accountId: account.id,
  });

  await act(async () => {
    expect(await result.current.disconnect(account.id)).toBe(false);
  });

  expect(disconnect).not.toHaveBeenCalled();

  await act(async () => {
    finishSync(makeReport("successful"));
    await pending;
  });

  expect(result.current.operation).toBeNull();
});

it("removes a disconnected account after refreshing", async () => {
  const { repository, list, disconnect } = makeRepository();

  disconnect.mockImplementation(() => {
    list.mockResolvedValue([]);
    return Promise.resolve(true);
  });

  const { result } = renderHook(() => useCalendarAccounts(repository));

  await waitFor(() => expect(result.current.accounts).toEqual([account]));

  await act(async () => {
    expect(await result.current.disconnect(account.id)).toBe(true);
  });

  expect(result.current.accounts).toEqual([]);
  expect(result.current.operation).toBeNull();
  expect(result.current.operationError).toBeNull();
});
