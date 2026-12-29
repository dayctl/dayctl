import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { localDateTimeToIso } from "../events/utils/eventDate";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";

beforeEach(() => {
  localStorage.setItem(
    PREFERENCES_STORAGE_KEY,
    JSON.stringify({ version: 1, vimEnabled: false, startupView: "week", lastView: "week" }),
  );
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 7, 12));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve)));
const selected = () =>
  document.querySelector('[aria-label="Mini calendar"] [aria-pressed="true"]')?.ariaLabel;

async function setup() {
  const repository = createMemoryEventRepository();

  await repository.create({
    title: "Review",
    startsAt: localDateTimeToIso("2026-12-08", "10:00"),
    endsAt: localDateTimeToIso("2026-12-08", "11:00"),
  });
  const remove = vi.spyOn(repository, "delete");

  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} />
    </PreferencesProvider>,
  );
  await flush();

  return { remove };
}

it("moves with arrows over the calendar but leaves arrows to focused settings controls", async () => {
  await setup();
  const before = selected();

  fireEvent.keyDown(window, { key: "ArrowRight" });
  const after = selected();
  expect(after).not.toBe(before);

  fireEvent.keyDown(window, { key: ",", ctrlKey: true });
  const control = screen.getAllByRole("switch")[0];
  fireEvent.keyDown(control, { key: "ArrowRight" });
  fireEvent.keyDown(control, { key: "Delete" });

  fireEvent.keyDown(control, { key: "Escape" });
  expect(selected()).toBe(after);
  expect(screen.queryByText(/Delete “Review”\?/)).toBeNull();
});

it("never deletes without an explicit event selection", async () => {
  const { remove } = await setup();

  fireEvent.keyDown(window, { key: "Delete" });
  fireEvent.keyDown(window, { key: "Backspace" });

  expect(screen.queryByText(/Delete “Review”\?/)).toBeNull();
  expect(remove).not.toHaveBeenCalled();
});
