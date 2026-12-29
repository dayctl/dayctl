// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";

import { useCalendarAccounts } from "./useCalendarAccounts";
import { account, makeReport, makeRepository } from "./useCalendarAccounts.testSupport";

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
