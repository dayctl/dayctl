import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";

import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";

import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
import {
  expectEditorMode,
  findDetails,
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

it("cancels ga before an Escape can close a new editor and clears the pending hint", () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  pressEscape();
  expectEditorMode("normal");
  const title = screen.getByLabelText("Event title");
  title.focus();
  fireEvent.keyDown(title, { key: "g" });

  expect(document.querySelector("[data-keyboard-pending]")?.textContent).toBe("g");
  pressEscape();

  expect(overlay()).not.toBeNull();
  expectEditorMode("normal");
  expect(document.querySelector("[data-keyboard-pending]")?.textContent).toBe("");

  pressEscape();
  expect(overlay()).toBeNull();
});

it("does not carry a pending sequence into a reopened editor", () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  pressEscape();
  const firstTitle = screen.getByLabelText("Event title");
  firstTitle.focus();
  fireEvent.keyDown(firstTitle, { key: "g" });
  pressEscape();
  pressEscape();
  expect(overlay()).toBeNull();

  fireEvent.keyDown(window, { key: "a" });
  pressEscape();
  const nextTitle = screen.getByLabelText("Event title");
  nextTitle.focus();
  fireEvent.keyDown(nextTitle, { key: "a" });

  expectEditorMode("insert");
  expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
    "false",
  );
});

it("cancels ga before returning an existing event editor to details", async () => {
  const { row, update } = await renderWithEvent();
  fireEvent.click(row);
  await findDetails();
  fireEvent.click(screen.getByRole("button", { name: "Edit event" }));
  pressEscape();

  const title = screen.getByLabelText("Event title");
  title.focus();
  fireEvent.keyDown(title, { key: "g" });
  pressEscape();

  expect(screen.getByRole("dialog", { name: "Edit event" })).toBeTruthy();
  expectEditorMode("normal");
  pressEscape();
  expect(await findDetails()).toBeTruthy();
  expect(update).not.toHaveBeenCalled();
});

it("clears pending ga on field focus change and keeps nested pickers in control", async () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  pressEscape();
  const title = screen.getByLabelText("Event title");
  title.focus();
  fireEvent.keyDown(title, { key: "g" });
  act(() => screen.getByLabelText("Location").focus());

  expect(document.querySelector("[data-keyboard-pending]")?.textContent).toBe("");
  fireEvent.keyDown(screen.getByLabelText("Location"), { key: "a" });
  expectEditorMode("insert");

  pressEscape();
  const startDate = screen.getByLabelText("Starts date");
  fireEvent.keyDown(startDate, { key: "Enter" });
  fireEvent.keyDown(startDate, { key: "g" });
  fireEvent.keyDown(startDate, { key: "a" });

  expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
    "false",
  );
  expect(screen.getByRole("dialog", { name: "Starts date date picker" })).toBeTruthy();
  const allDay = screen.getByRole("switch", { name: "All day" });

  pressEscape();
  const startTime = screen.getByLabelText("Starts time");
  fireEvent.keyDown(startTime, { key: "Enter" });
  const timePicker = await screen.findByRole("listbox", { name: "Starts time picker" });
  fireEvent.keyDown(startTime, { key: "g" });
  fireEvent.keyDown(startTime, { key: "a" });
  expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
    "false",
  );
  expect(timePicker).toBeTruthy();

  pressEscape();
  const calendar = screen.getByRole("combobox", { name: "Calendar" });
  fireEvent.keyDown(calendar, { key: "Enter" });
  await screen.findByRole("option", { name: "Personal" });
  fireEvent.keyDown(calendar, { key: "g" });
  fireEvent.keyDown(calendar, { key: "a" });
  expect(allDay.getAttribute("aria-checked")).toBe("false");
});

it.each(["Starts time", "Ends time"])("keeps valid focus when ga hides %s", (label) => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  pressEscape();
  const time = screen.getByLabelText(label);
  time.focus();
  fireEvent.keyDown(time, { key: "g" });
  fireEvent.keyDown(time, { key: "a" });

  const allDay = screen.getByRole("switch", { name: "All day" });
  expect(allDay.getAttribute("aria-checked")).toBe("true");
  expect(document.activeElement).toBe(allDay);
  expect(document.activeElement).not.toBe(document.body);
  expect(screen.queryByLabelText(label)).toBeNull();
});
