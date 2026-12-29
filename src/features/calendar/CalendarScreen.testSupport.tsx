import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, vi } from "vitest";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
import type { EventEditorMode } from "../events/eventOverlay.types";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

beforeEach(() => {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(() => {
    const rects = [new DOMRect(0, 0, 100, 30)];

    return Object.assign(rects, {
      item: (index: number) => rects[index] ?? null,
    });
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(async () => {
  cleanup();
  await new Promise((resolve) => setTimeout(resolve));
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

export async function selectCalendarView(view: "Day" | "Week" | "Month") {
  const button = within(screen.getByRole("group", { name: "Calendar view" })).getByRole("button", {
    name: view,
  });
  fireEvent.click(button);

  await waitFor(() => expect(button.getAttribute("aria-pressed")).toBe("true"));
}

export const overlay = () =>
  screen.queryByRole("dialog", { name: /^(New event|Edit event|Event details)$/ });

export const findDetails = () => screen.findByRole("dialog", { name: "Event details" });

export function getEditorForm() {
  const form = screen.getByLabelText("Event title").closest("form");

  if (!form) throw new Error("Event editor form was not rendered.");

  return form;
}

export function expectEditorMode(mode: EventEditorMode) {
  expect(getEditorForm().getAttribute("data-keyboard-mode")).toBe(mode);
}

export function pressEscape() {
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
}

export async function saveAndReopen(button: string, title: string) {
  const form = screen.getByLabelText("Event title").closest("form")!;
  expect(
    Array.from(form.querySelectorAll("input"))
      .filter((input) => !input.checkValidity())
      .map((input) => [input.getAttribute("aria-label"), input.value, input.validationMessage]),
  ).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: button }));
  await waitFor(() => expect(overlay()).toBeNull());
  const timeline = screen.getByRole("region", { name: "Timeline" });
  fireEvent.click(within(timeline).getByText(title).closest("button")!);

  return findDetails();
}

export async function renderWithEvent(date = "2027-01-01") {
  const repository = createMemoryEventRepository();
  const [year, month, day] = date.split("-").map(Number);
  await repository.create({
    title: "Stored",
    startsAt: new Date(year, month - 1, day, 9).toISOString(),
    endsAt: new Date(year, month - 1, day, 10).toISOString(),
  });
  const update = vi.spyOn(repository, "update");
  const createImplementation = repository.create.bind(repository);
  const create = vi.spyOn(repository, "create");
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={repository} />
    </PreferencesProvider>,
  );
  fireEvent.keyDown(window, { key: ":" });
  const command = screen.getByLabelText("Calendar command");
  fireEvent.change(command, { target: { value: `goto ${date}` } });
  fireEvent.keyDown(command, { key: "Enter" });

  const timeline = screen.getByRole("region", { name: "Timeline" });
  await waitFor(() => expect(timeline.querySelector("[data-timeline-event]")).toBeTruthy());

  return {
    repository,
    update,
    create,
    createImplementation,
    date,
    row: timeline.querySelector("[data-timeline-event]")!,
  };
}

export async function clickOutside() {
  await act(() => new Promise<void>((resolve) => setTimeout(resolve)));
  fireEvent.pointerDown(document.body, { button: 0, pointerType: "mouse" });
  fireEvent.click(document.body);
}

export function stubCompactLayout() {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}
