import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";

import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";

import { WorkspaceScreen } from "../../app/workspace/WorkspaceScreen";
import {
  expectEditorMode,
  overlay,
  pressEscape,
  stubCompactLayout,
} from "./CalendarScreen.testSupport";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

beforeEach(() => {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(new Date().setHours(9, 0, 0, 0)));
});

it("shows editor-only status hints and restores calendar hints after closing", () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });
  expect(screen.getByText("INSERT")).toBeTruthy();
  expect(screen.getByText("EDITOR")).toBeTruthy();
  expect(screen.getByText("Next field")).toBeTruthy();

  pressEscape();
  expect(screen.getByText("NORMAL")).toBeTruthy();
  expect(screen.getByText("EDITOR")).toBeTruthy();
  expect(screen.getByText("Move")).toBeTruthy();
  expect(screen.queryByText("New")).toBeNull();

  pressEscape();
  expect(screen.queryByText("EDITOR")).toBeNull();
  expect(screen.getByText("New")).toBeTruthy();
});

it("shows the floating create button on compact layouts and hides it while editing", () => {
  stubCompactLayout();
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  const fabs = () => document.querySelectorAll('button[aria-label="New event"]');
  expect(fabs()).toHaveLength(1);

  fireEvent.click(fabs()[0]);
  expect(screen.getByLabelText("Event title")).toBeTruthy();
  expect(fabs()).toHaveLength(0);
});

it("uses a sheet dialog with the same editor on compact layouts", () => {
  stubCompactLayout();
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.click(document.querySelector('button[aria-label="New event"]')!);

  const sheet = screen.getByRole("dialog", { name: "New event" });
  expect(sheet.className).toContain("ds-sheet-enter");
  expect(sheet.contains(screen.getByLabelText("Event title"))).toBe(true);

  pressEscape();
  fireEvent.keyDown(screen.getByLabelText("Event title"), { key: "g" });
  fireEvent.keyDown(screen.getByLabelText("Event title"), { key: "a" });
  expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe("true");
});

it("preserves editor values when switching between Normal and Insert modes", () => {
  render(
    <PreferencesProvider>
      <WorkspaceScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );

  fireEvent.keyDown(window, { key: "a" });

  const title = screen.getByLabelText<HTMLInputElement>("Event title");

  expectEditorMode("insert");

  fireEvent.change(title, {
    target: { value: "Meeting" },
  });

  pressEscape();

  expectEditorMode("normal");
  expect(document.activeElement).toBe(title);
  expect(title.getAttribute("aria-readonly")).toBe("true");

  fireEvent.change(title, {
    target: { value: "Unexpected change" },
  });

  expect(title.value).toBe("Meeting");

  fireEvent.keyDown(title, { key: "i" });

  expectEditorMode("insert");
  expect(title.getAttribute("aria-readonly")).not.toBe("true");

  fireEvent.change(title, {
    target: { value: "Updated meeting" },
  });

  expect(title.value).toBe("Updated meeting");

  pressEscape();

  expectEditorMode("normal");
  expect(title.value).toBe("Updated meeting");
  expect(overlay()).not.toBeNull();
});
