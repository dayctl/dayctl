import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";

import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";

import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
import {
  clickOutside,
  expectEditorMode,
  overlay,
  pressEscape,
  renderWithEvent,
} from "./CalendarScreen.testSupport";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

beforeEach(() => {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(new Date().setHours(9, 0, 0, 0)));
});

it("keeps calendar shortcuts out of the editor and restores them after dismissal", async () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  pressEscape();
  expectEditorMode("normal");

  const title = screen.getByLabelText("Event title");
  for (const key of ["d", "w", "m", "e", "x", "g", "g", ":", "h", "j", "k", "l"]) {
    fireEvent.keyDown(title, { key });
  }
  fireEvent.keyDown(screen.getByLabelText("Location"), { key: "h" });
  fireEvent.keyDown(window, { key: "w" });
  fireEvent.keyDown(document, { key: "m" });
  fireEvent.keyDown(screen.getByRole("button", { name: "Previous month" }), { key: "d" });

  expect(screen.getByRole("region", { name: "Month calendar" })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Week calendar" })).toBeNull();
  expect(screen.queryByRole("region", { name: "Day calendar" })).toBeNull();
  expect(overlay()).not.toBeNull();
  expectEditorMode("command");

  const editorCommand = screen.getByRole("combobox", { name: "Command" });
  expect(editorCommand.closest("form")?.getAttribute("data-keyboard-context")).toBe("event-editor");
  expect(screen.queryByRole("combobox", { name: "Calendar command" })).toBeNull();
  fireEvent.change(editorCommand, { target: { value: "today" } });
  fireEvent.keyDown(editorCommand, { key: "Enter" });
  expect(screen.getByRole("region", { name: "Month calendar" })).toBeTruthy();
  expect(overlay()).not.toBeNull();
  expect(screen.getByText("Unknown command: today")).toBeTruthy();

  fireEvent.keyDown(editorCommand, { key: "Escape" });
  expectEditorMode("normal");

  fireEvent.keyDown(title, { key: "a" });
  expectEditorMode("insert");
  expect(overlay()).not.toBeNull();
  pressEscape();
  expectEditorMode("normal");

  const dateInput = screen.getByLabelText("Starts date");
  dateInput.focus();
  fireEvent.keyDown(dateInput, { key: "Enter" });
  const picker = await screen.findByRole("dialog", { name: "Starts date date picker" });
  const dateButton = within(picker)
    .getAllByRole("button")
    .find((button) => /\d{2}\.\d{2}\.\d{4}$/.test(button.getAttribute("aria-label") ?? ""));
  if (!dateButton) {
    throw new Error("Expected a date choice in the open picker.");
  }
  fireEvent.keyDown(dateButton, { key: "w" });

  expect(screen.getByRole("region", { name: "Month calendar" })).toBeTruthy();
  expectEditorMode("normal");

  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Starts date date picker" })).toBeNull(),
  );
  expect(overlay()).not.toBeNull();
  expectEditorMode("normal");

  pressEscape();
  expect(overlay()).toBeNull();

  fireEvent.keyDown(window, { key: ":" });
  const calendarCommand = screen.getByRole("combobox", { name: "Calendar command" });
  fireEvent.change(calendarCommand, { target: { value: "week" } });
  fireEvent.keyDown(calendarCommand, { key: "Enter" });
  expect(screen.getByRole("region", { name: "Week calendar" })).toBeTruthy();
});

it("keeps the editor and its values when saving fails", async () => {
  const { create } = await renderWithEvent();
  create.mockRejectedValueOnce(new Error("disk"));

  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Retry me" } });
  fireEvent.click(screen.getByRole("button", { name: "Create event" }));

  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>("Event title").value).toBe("Retry me");

  fireEvent.click(screen.getByRole("button", { name: "Create event" }));
  await waitFor(() => expect(overlay()).toBeNull());
  expect(create).toHaveBeenCalledTimes(2);
});

it("blocks dismissal while a save is in flight", async () => {
  const { create, createImplementation, repository } = await renderWithEvent();

  let releaseSave!: () => void;
  const saveGate = new Promise<void>((resolve) => {
    releaseSave = resolve;
  });

  create.mockImplementationOnce(async (input) => {
    await saveGate;
    return createImplementation(input);
  });

  fireEvent.keyDown(window, { key: "a" });
  fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Slow" } });
  const title = screen.getByLabelText("Event title");
  fireEvent.keyDown(title, { key: "Enter", ctrlKey: true });
  fireEvent.keyDown(title, { key: "Enter", ctrlKey: true, repeat: true });
  fireEvent.submit(title.closest("form")!);

  await clickOutside();
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "g" });
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "a" });

  expect(overlay()).not.toBeNull();
  expect(create).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
    "false",
  );

  await act(async () => {
    releaseSave();
    await saveGate;
  });

  await waitFor(() => expect(overlay()).toBeNull());
  expect(await repository.list()).toHaveLength(2);
});
