import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";

import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";

import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
import { expectEditorMode, overlay, pressEscape } from "./CalendarScreen.testSupport";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

beforeEach(() => {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(new Date().setHours(9, 0, 0, 0)));
});

it("keeps DatePicker Escape and Vim keys inside the picker", async () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });

  const dateInput = screen.getByLabelText("Starts date");

  expectEditorMode("insert");

  dateInput.focus();
  fireEvent.keyDown(dateInput, { key: "ArrowDown" });

  const picker = await screen.findByRole("dialog", {
    name: "Starts date date picker",
  });

  fireEvent.keyDown(document.activeElement!, { key: "w" });

  expect(screen.getByRole("region", { name: "Month calendar" })).toBeTruthy();

  expect(screen.queryByRole("region", { name: "Week calendar" })).toBeNull();

  expect(picker).toBeTruthy();

  pressEscape();

  await waitFor(() => {
    expect(
      screen.queryByRole("dialog", {
        name: "Starts date date picker",
      }),
    ).toBeNull();
  });

  expectEditorMode("insert");

  await waitFor(() => {
    expect(document.activeElement).toBe(dateInput);
  });

  pressEscape();

  expectEditorMode("normal");
  expect(overlay()).not.toBeNull();

  pressEscape();

  expect(overlay()).toBeNull();
});

it("opens and closes DatePicker in Normal mode without leaving the editor", async () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });

  pressEscape();

  expectEditorMode("normal");

  const dateInput = screen.getByLabelText("Starts date");

  dateInput.focus();

  expect(dateInput.getAttribute("aria-readonly")).toBe("true");

  fireEvent.keyDown(dateInput, { key: "Enter" });

  expect(
    await screen.findByRole("dialog", {
      name: "Starts date date picker",
    }),
  ).toBeTruthy();

  expectEditorMode("normal");

  pressEscape();

  await waitFor(() => {
    expect(
      screen.queryByRole("dialog", {
        name: "Starts date date picker",
      }),
    ).toBeNull();
  });

  expectEditorMode("normal");
  expect(overlay()).not.toBeNull();

  await waitFor(() => {
    expect(document.activeElement).toBe(dateInput);
  });

  pressEscape();

  expect(overlay()).toBeNull();
});

it("opens and closes TimePicker in Normal mode without leaving the editor", async () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });

  pressEscape();

  expectEditorMode("normal");

  const timeInput = screen.getByLabelText("Starts time");

  timeInput.focus();

  expect(timeInput.getAttribute("aria-readonly")).toBe("true");

  fireEvent.keyDown(timeInput, { key: "Enter" });

  expect(await screen.findByRole("listbox")).toBeTruthy();

  expectEditorMode("normal");

  pressEscape();

  await waitFor(() => {
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  expectEditorMode("normal");
  expect(overlay()).not.toBeNull();
  expect(document.activeElement).toBe(timeInput);

  pressEscape();

  expect(overlay()).toBeNull();
});
