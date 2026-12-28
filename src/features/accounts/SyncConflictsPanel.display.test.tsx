import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { SyncConflict } from "./account.types";
import type { ConflictRepository } from "./conflictRepository";
import { SyncConflictsPanel } from "./SyncConflictsPanel";
import { conflict, renderPanel } from "./SyncConflictsPanel.testSupport";

afterEach(cleanup);

it("shows relevant differences and applies an explicitly selected resolution", async () => {
  const resolve = vi.fn().mockResolvedValue({ queued: false, changed: true });
  const repository: ConflictRepository = {
    list: vi.fn().mockResolvedValue([conflict]),
    get: vi.fn().mockResolvedValue(conflict),
    resolve,
    subscribe: vi.fn().mockResolvedValue(() => undefined),
  };
  renderPanel(repository);
  fireEvent.click(await screen.findByRole("button", { name: /Project review/ }));
  expect(await screen.findByText("Local title")).toBeTruthy();
  expect(screen.getByText("Google title")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Use remote version" }));
  expect(screen.getByText(/replaces your pending local version/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  await waitFor(() =>
    expect(resolve).toHaveBeenCalledWith(conflict.summary.id, "revision-one", "useRemote"),
  );
});

it("keeps queued outcomes pending", async () => {
  const queued = { ...conflict, summary: { ...conflict.summary, state: "queued" as const } };
  const resolve = vi.fn().mockResolvedValue({ queued: true, changed: false });
  let notify: (() => void) | undefined;
  const list = vi
    .fn()
    .mockResolvedValueOnce([conflict])
    .mockResolvedValueOnce([queued])
    .mockResolvedValueOnce([]);
  const repository: ConflictRepository = {
    list,
    get: vi.fn().mockResolvedValue(conflict),
    resolve,
    subscribe: vi.fn((onChange: () => void) => {
      notify = onChange;
      return Promise.resolve(() => undefined);
    }),
  };
  renderPanel(repository);
  fireEvent.click(await screen.findByRole("button", { name: /Project review/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Keep my version" }));
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  expect(
    await screen.findByText("Resolution queued; waiting for the calendar provider."),
  ).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Keep both" })).toBeNull();
  notify?.();
  expect(
    await screen.findByText("Resolution completed and confirmed by the calendar provider."),
  ).toBeTruthy();
});

it("offers retry for a failed resolution without creating another event", async () => {
  const failed = { ...conflict, summary: { ...conflict.summary, state: "failed" as const } };
  const resolve = vi.fn().mockResolvedValue({ queued: true, changed: false });
  const repository: ConflictRepository = {
    list: vi.fn().mockResolvedValue([failed]),
    get: vi.fn().mockResolvedValue(failed),
    resolve,
    subscribe: vi.fn().mockResolvedValue(() => undefined),
  };
  renderPanel(repository);
  fireEvent.click(await screen.findByRole("button", { name: /Project review/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Retry resolution" }));
  expect(screen.getByText(/without creating another event/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  await waitFor(() =>
    expect(resolve).toHaveBeenCalledWith(conflict.summary.id, "revision-one", "retry"),
  );
});

it("requests conflicts scoped to the selected account", async () => {
  const list = vi.fn().mockResolvedValue([]);
  const repository: ConflictRepository = {
    list,
    get: vi.fn(),
    resolve: vi.fn(),
    subscribe: vi.fn().mockResolvedValue(() => undefined),
  };
  render(
    <SyncConflictsPanel repository={repository} accountId="account-one" onBack={() => undefined} />,
  );
  await waitFor(() => expect(list).toHaveBeenCalledWith("account-one"));
});

it("says when a series change is only partly applied and what each choice does", async () => {
  const partial: SyncConflict = {
    ...conflict,
    canKeepBoth: false,
    seriesScope: "following",
    partlyApplied: true,
  };
  renderPanel({
    list: () => Promise.resolve([partial]),
    get: () => Promise.resolve(partial),
    resolve: vi.fn(),
    subscribe: () => Promise.resolve(() => undefined),
  });

  fireEvent.click(await screen.findByText(partial.summary.title));

  expect(await screen.findByText(/only partly applied/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Keep both" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Use remote version" }));
  expect(screen.getByText(/not undone/)).toBeTruthy();
});
