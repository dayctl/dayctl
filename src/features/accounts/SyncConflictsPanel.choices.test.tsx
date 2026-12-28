import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { ConflictRepository } from "./conflictRepository";

import { conflict, renderPanel } from "./SyncConflictsPanel.testSupport";

afterEach(cleanup);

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
