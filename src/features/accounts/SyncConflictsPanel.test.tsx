import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { SyncConflict } from "./account.types";
import type { ConflictRepository } from "./conflictRepository";
import { SyncConflictsPanel } from "./SyncConflictsPanel";

afterEach(cleanup);

const conflict: SyncConflict = {
  summary: {
    id: "00000000-0000-4000-8000-000000000001",
    revision: "revision-one",
    accountId: "account-one",
    accountEmail: "person@example.com",
    calendarId: "calendar-one",
    calendarName: "Work",
    title: "Project review",
    kind: "updatedOnBoth",
    state: "open",
  },
  local: {
    title: "Local title",
    allDay: true,
    startsAt: "2026-12-07",
    endsAt: "2026-12-08",
    location: null,
    description: null,
  },
  remote: {
    title: "Google title",
    allDay: true,
    startsAt: "2026-12-08",
    endsAt: "2026-12-09",
    location: null,
    description: null,
  },
  localDeleted: false,
  remoteDeleted: false,
  canKeepLocal: true,
  canUseRemote: true,
  canKeepBoth: true,
};

function renderPanel(repository: ConflictRepository) {
  return render(<SyncConflictsPanel repository={repository} onBack={() => undefined} />);
}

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

it("refreshes the inspected revision after a stale-choice error", async () => {
  const updated = { ...conflict, summary: { ...conflict.summary, revision: "revision-two" } };
  const resolve = vi
    .fn()
    .mockRejectedValueOnce(new Error("This conflict changed. Review the latest versions."))
    .mockResolvedValueOnce({ queued: true, changed: false });
  const repository: ConflictRepository = {
    list: vi.fn().mockResolvedValue([conflict]),
    get: vi.fn().mockResolvedValueOnce(conflict).mockResolvedValue(updated),
    resolve,
    subscribe: vi.fn().mockResolvedValue(() => undefined),
  };
  renderPanel(repository);
  fireEvent.click(await screen.findByRole("button", { name: /Project review/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Keep my version" }));
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Apply" }).hasAttribute("disabled")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Keep my version" }));
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  await waitFor(() => {
    expect(resolve).toHaveBeenNthCalledWith(1, conflict.summary.id, "revision-one", "keepLocal");
    expect(resolve).toHaveBeenNthCalledWith(2, conflict.summary.id, "revision-two", "keepLocal");
  });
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

it("keeps conflict choices unchanged until the user applies one", async () => {
  const resolve = vi.fn().mockResolvedValue({ queued: false, changed: true });
  const repository: ConflictRepository = {
    list: vi.fn().mockResolvedValue([conflict]),
    get: vi.fn().mockResolvedValue(conflict),
    resolve,
    subscribe: vi.fn().mockResolvedValue(() => undefined),
  };
  renderPanel(repository);
  fireEvent.click(await screen.findByRole("button", { name: /Project review/ }));
  const dialog = await screen.findByRole("dialog");

  fireEvent.keyDown(dialog, { key: "Enter", ctrlKey: true });
  expect(resolve).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Keep my version" }));
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(resolve).not.toHaveBeenCalled();

  fireEvent.click(await screen.findByRole("button", { name: /Project review/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Use remote version" }));
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Enter", ctrlKey: true });
  await waitFor(() =>
    expect(resolve).toHaveBeenCalledWith(conflict.summary.id, "revision-one", "useRemote"),
  );
});

it("keeps Apply disabled until a choice is explicitly selected", async () => {
  const repository: ConflictRepository = {
    list: vi.fn().mockResolvedValue([conflict]),
    get: vi.fn().mockResolvedValue(conflict),
    resolve: vi.fn(),
    subscribe: vi.fn().mockResolvedValue(() => undefined),
  };
  renderPanel(repository);
  const opener = await screen.findByRole("button", { name: /Project review/ });
  fireEvent.click(opener);

  expect((await screen.findByRole<HTMLButtonElement>("button", { name: "Apply" })).disabled).toBe(
    true,
  );
  expect(screen.getByRole("button", { name: "Keep my version" }).getAttribute("aria-pressed")).toBe(
    "false",
  );
});

it("applies keyboard choice with Ctrl+Enter and restores focus after Escape", async () => {
  const resolve = vi.fn().mockResolvedValue({ queued: false, changed: true });
  const repository: ConflictRepository = {
    list: vi.fn().mockResolvedValue([conflict]),
    get: vi.fn().mockResolvedValue(conflict),
    resolve,
    subscribe: vi.fn().mockResolvedValue(() => undefined),
  };
  renderPanel(repository);
  const opener = await screen.findByRole("button", { name: /Project review/ });
  fireEvent.click(opener);
  await screen.findByRole("dialog", { name: "Resolve synchronization conflict" });
  fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
  fireEvent.keyDown(document.activeElement!, { key: "Enter", ctrlKey: true });

  await waitFor(() =>
    expect(resolve).toHaveBeenCalledExactlyOnceWith(
      conflict.summary.id,
      "revision-one",
      "useRemote",
    ),
  );

  fireEvent.click(opener);
  await screen.findByRole("dialog", { name: "Resolve synchronization conflict" });
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await waitFor(() => expect(document.activeElement).toBe(opener));
});

it("does not submit twice or dismiss while Apply is busy", async () => {
  let finish: (() => void) | undefined;
  const resolve = vi.fn(
    () =>
      new Promise<{ queued: boolean; changed: boolean }>(
        (done) => (finish = () => done({ queued: false, changed: true })),
      ),
  );
  const repository: ConflictRepository = {
    list: vi.fn().mockResolvedValue([conflict]),
    get: vi.fn().mockResolvedValue(conflict),
    resolve,
    subscribe: vi.fn().mockResolvedValue(() => undefined),
  };
  renderPanel(repository);
  fireEvent.click(await screen.findByRole("button", { name: /Project review/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Keep my version" }));
  const apply = screen.getByRole("button", { name: "Apply" });
  fireEvent.click(apply);
  fireEvent.click(apply);
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });

  expect(resolve).toHaveBeenCalledOnce();
  expect(screen.getByRole("dialog", { name: "Resolve synchronization conflict" })).toBeTruthy();
  finish?.();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
