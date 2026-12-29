// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { CalendarSyncReport } from "../account.types";
import type { AccountRepository } from "../accountRepository";
import { useCalendarAccounts } from "./useCalendarAccounts";
import { account, makeReport, makeRepository } from "./useCalendarAccounts.testSupport";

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

it("reports a private subscription address as a question, not as an error", async () => {
  const { repository } = makeRepository();
  const subscribeCalendar = vi.fn<AccountRepository["subscribeCalendar"]>();
  repository.subscribeCalendar = subscribeCalendar;
  subscribeCalendar
    .mockRejectedValueOnce(
      Object.assign(new Error("private"), { code: "SUBSCRIPTION_PRIVATE_NETWORK" }),
    )
    .mockRejectedValueOnce(new Error("This address does not contain a calendar."));
  const { result } = renderHook(() => useCalendarAccounts(repository));
  await waitFor(() => expect(result.current.loading).toBe(false));

  await act(async () => {
    expect(await result.current.subscribe("https://nas.local/a.ics", false)).toBe("privateNetwork");
  });
  expect(result.current.operationError).toBeNull();
  await act(async () => {
    expect(await result.current.subscribe("https://nas.local/a.ics", true)).toBe("failed");
  });
  expect(result.current.operationError).toBe("This address does not contain a calendar.");
});

it("reconnects each account through its own provider", async () => {
  const { repository, list } = makeRepository();
  const reconnect = vi.fn<AccountRepository["reconnect"]>().mockResolvedValue(account);
  const connectOutlook = vi.fn<AccountRepository["connectOutlook"]>().mockResolvedValue(account);
  Object.assign(repository, { reconnect, connectOutlook });
  list.mockResolvedValue([account, { ...account, id: "outlook", provider: "outlook" }]);
  const { result } = renderHook(() => useCalendarAccounts(repository));
  await waitFor(() => expect(result.current.accounts).toHaveLength(2));

  await act(() => result.current.reconnect(account.id, true));
  await act(() => result.current.reconnect("outlook"));
  expect(reconnect).toHaveBeenCalledExactlyOnceWith(account.id, true);
  expect(connectOutlook).toHaveBeenCalledExactlyOnceWith("outlook");
});
