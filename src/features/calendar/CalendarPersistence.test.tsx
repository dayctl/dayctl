import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi, beforeEach } from "vitest";

import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

beforeEach(() => {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
});

afterEach(cleanup);

function title() {
  return screen.getByLabelText<HTMLInputElement>("Event title");
}

it("keeps the draft after a failed save, blocks duplicates and allows retry", async () => {
  const repository = createMemoryEventRepository();
  let fail: (error: Error) => void = () => undefined;
  const create = vi.spyOn(repository, "create").mockImplementationOnce(
    () =>
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
  );
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(title(), { target: { value: "Dentist" } });
  fireEvent.click(screen.getByRole("button", { name: "Create event" }));

  const pending = screen.getByRole<HTMLButtonElement>("button", { name: "Saving…" });
  expect(pending.disabled).toBe(true);
  fireEvent.submit(pending.closest("form")!);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.keyDown(pending.closest("form")!, { key: "Escape" });
  await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(1));
  expect(title().value).toBe("Dentist");

  fail(new Error("Unable to access the event database."));

  expect((await screen.findByRole("alert")).textContent).toContain("Unable to access");
  expect(title().value).toBe("Dentist");

  fireEvent.click(screen.getByRole("button", { name: "Create event" }));

  await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(create).toHaveBeenCalledTimes(2);
});

it("keeps the event visible when deleting fails", async () => {
  const repository = createMemoryEventRepository();
  vi.spyOn(repository, "delete").mockRejectedValue(new Error("Disk full"));
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(title(), { target: { value: "Dentist" } });
  fireEvent.click(screen.getByRole("button", { name: "Create event" }));
  await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const timeline = screen.getByRole("region", { name: "Timeline" });
  fireEvent.click(timeline.querySelector("[data-timeline-event]")!);
  fireEvent.click(screen.getByRole("button", { name: "Delete event" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));

  expect(await screen.findByText("Disk full")).toBeTruthy();
  expect(screen.getByRole("heading", { level: 2, name: "Dentist" })).toBeTruthy();
});

it("offers a retry when storage cannot be opened", async () => {
  const repository = createMemoryEventRepository();
  vi.spyOn(repository, "listRange").mockRejectedValueOnce(new Error("Unable to open."));
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} />
    </PreferencesProvider>,
  );

  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));

  await vi.waitFor(() => expect(screen.queryByRole("button", { name: "Try again" })).toBeNull());
});
