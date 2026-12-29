import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

it.each([
  ["Starts time", "10:30"],
  ["Ends time", "14:30"],
])("selects a value from %s in Normal mode", async (label, value) => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  pressEscape();

  expectEditorMode("normal");

  const input = screen.getByLabelText<HTMLInputElement>(label);

  input.focus();

  expect(input.getAttribute("aria-readonly")).toBe("true");
  expect(input.value).not.toBe(value);

  fireEvent.keyDown(input, { key: "Enter" });

  const picker = await screen.findByRole("listbox", {
    name: `${label} picker`,
  });

  fireEvent.click(within(picker).getByRole("option", { name: value }));

  await waitFor(() => {
    expect(
      screen.queryByRole("listbox", {
        name: `${label} picker`,
      }),
    ).toBeNull();

    expect(input.value).toBe(value);
    expect(document.activeElement).toBe(input);
  });

  expectEditorMode("normal");
  expect(input.getAttribute("aria-readonly")).toBe("true");
  expect(overlay()).not.toBeNull();
});

it("selects a time using keyboard navigation in Normal mode", async () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  pressEscape();

  expectEditorMode("normal");

  const input = screen.getByLabelText<HTMLInputElement>("Starts time");
  const originalValue = input.value;

  input.focus();

  fireEvent.keyDown(input, { key: "Enter" });

  const picker = await screen.findByRole("listbox", {
    name: "Starts time picker",
  });

  const originalActiveId = input.getAttribute("aria-activedescendant");

  expect(originalActiveId).toBeTruthy();

  fireEvent.keyDown(input, { key: "ArrowDown" });

  const activeId = input.getAttribute("aria-activedescendant");

  expect(activeId).toBeTruthy();
  expect(activeId).not.toBe(originalActiveId);

  const activeOption = within(picker)
    .getAllByRole("option")
    .find((option) => option.id === activeId);

  expect(activeOption).toBeTruthy();

  const expectedValue = activeOption?.textContent;

  fireEvent.keyDown(input, { key: "Enter" });

  await waitFor(() => {
    expect(
      screen.queryByRole("listbox", {
        name: "Starts time picker",
      }),
    ).toBeNull();

    expect(input.value).toBe(expectedValue);
  });

  expect(input.value).not.toBe(originalValue);
  expect(document.activeElement).toBe(input);
  expectEditorMode("normal");
});

it.each(["Starts date", "Ends date"])("selects a value from %s in Normal mode", async (label) => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  pressEscape();

  expectEditorMode("normal");

  const input = screen.getByLabelText<HTMLInputElement>(label);
  const originalValue = input.value;

  input.focus();

  expect(input.getAttribute("aria-readonly")).toBe("true");

  fireEvent.keyDown(input, { key: "Enter" });

  const picker = await screen.findByRole("dialog", {
    name: `${label} date picker`,
  });

  const dates = within(picker)
    .getAllByRole("button")
    .filter(
      (button): button is HTMLButtonElement =>
        button instanceof HTMLButtonElement &&
        !button.disabled &&
        button.getAttribute("aria-disabled") !== "true" &&
        /\d{2}\.\d{2}\.\d{4}$/.test(button.getAttribute("aria-label") ?? ""),
    );

  const target = dates.find(
    (button) => !button.getAttribute("aria-label")?.endsWith(originalValue),
  );

  if (!target) {
    throw new Error("No alternative selectable date was found.");
  }

  const expectedValue = target.getAttribute("aria-label")?.match(/\d{2}\.\d{2}\.\d{4}$/)?.[0];

  expect(expectedValue).toBeTruthy();

  fireEvent.click(target);

  await waitFor(() => {
    expect(
      screen.queryByRole("dialog", {
        name: `${label} date picker`,
      }),
    ).toBeNull();

    expect(input.value).toBe(expectedValue);
    expect(document.activeElement).toBe(input);
  });

  expect(input.value).not.toBe(originalValue);
  expectEditorMode("normal");
  expect(input.getAttribute("aria-readonly")).toBe("true");
  expect(overlay()).not.toBeNull();
});
