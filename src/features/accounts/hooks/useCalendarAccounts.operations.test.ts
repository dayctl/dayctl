import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";
import type { CalendarSyncReport } from "../account.types";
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
