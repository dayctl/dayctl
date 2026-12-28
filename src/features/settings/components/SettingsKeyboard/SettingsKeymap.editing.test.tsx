import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { shortcutRecording } from "../../../../app/keyboard/recordingState";

import { KEYMAP_TARGET_EVENT } from "./keymapEdits";
import { setup, choose, stored, recorder } from "./SettingsKeymap.testSupport";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

it("assigns a combination after the full key cycle and persists only the override", () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: "Add shortcut for New event at the cursor" }));

  expect(shortcutRecording.active).toBe(true);
  fireEvent.keyDown(recorder("New event at the cursor"), { key: "Control", ctrlKey: true });
  expect(stored()).toBeUndefined();
  fireEvent.keyDown(recorder("New event at the cursor"), { key: "j", ctrlKey: true });
  expect(stored()).toBeUndefined();
  fireEvent.keyUp(recorder("New event at the cursor"), { key: "j", ctrlKey: true });

  expect(stored()).toEqual({ standard: { "event.create": ["Mod+n", "Mod+j"] } });
  expect(shortcutRecording.active).toBe(false);

  fireEvent.click(screen.getByRole("button", { name: "Reset New event at the cursor" }));
  expect(stored()?.standard).toEqual({});
});

it("replaces an existing binding in place only on success and keeps it on Escape", () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: /^Ctrl\+N, shortcut for New event/ }));
  fireEvent.keyDown(recorder("New event at the cursor"), { key: "Escape" });
  expect(stored()).toBeUndefined();

  fireEvent.click(screen.getByRole("button", { name: /^Ctrl\+N, shortcut for New event/ }));
  fireEvent.keyDown(recorder("New event at the cursor"), { key: "j", ctrlKey: true });
  fireEvent.keyUp(recorder("New event at the cursor"), { key: "Control" });
  expect(stored()?.standard?.["event.create"]).toEqual(["Mod+j"]);
});

it("removes bindings with Delete and filters customized", () => {
  setup();
  const chip = screen.getByRole("button", { name: /^Delete, shortcut for Delete the selected/ });
  fireEvent.keyDown(chip, { key: "Delete" });
  expect(stored()?.standard?.["event.delete"]).toEqual(["Backspace"]);

  choose("Filter", "Customized");
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Clear filter" })).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Clear filter" }));
  expect(screen.getAllByRole("listitem").length).toBeGreaterThan(1);
});

it("records Vim sequences only after Enter and discards them on Escape", () => {
  setup("vim");
  fireEvent.click(screen.getByRole("button", { name: "Add shortcut for New event at the cursor" }));
  const input = recorder("New event at the cursor");

  fireEvent.keyDown(input, { key: "g" });
  fireEvent.keyDown(input, { key: "n" });
  expect(stored()).toBeUndefined();
  fireEvent.keyDown(input, { key: "Enter" });
  expect(stored()?.vim?.["event.create"]).toEqual(["a", "g n"]);

  fireEvent.click(screen.getByRole("button", { name: "Add shortcut for Next day" }));
  fireEvent.keyDown(recorder("Next day"), { key: "q" });
  fireEvent.keyDown(recorder("Next day"), { key: "Escape" });
  expect(stored()?.vim?.["calendar.nextDay"]).toBeUndefined();
});

it("focuses the binding named by a search result, clearing the filter and opening its group", async () => {
  setup();
  choose("Filter", "Customized");
  await new Promise((resolve) => setTimeout(resolve, 50));
  window.dispatchEvent(
    new CustomEvent(KEYMAP_TARGET_EVENT, {
      detail: { profile: "standard", command: "event.create" },
    }),
  );

  const chip = await screen.findByRole("button", {
    name: /^Ctrl\+N, shortcut for New event at the cursor/,
  });
  await vi.waitFor(() => expect(document.activeElement).toBe(chip));
});

it("moves between rows with arrows, edits with Enter and keeps one tab stop", async () => {
  setup();
  const stops = () => document.querySelectorAll('[data-keymap-nav][tabindex="0"]');

  expect(stops()).toHaveLength(1);
  const first = stops()[0] as HTMLElement;
  first.focus();
  fireEvent.keyDown(first, { key: "ArrowDown" });
  expect(document.activeElement).not.toBe(first);
  expect(stops()).toHaveLength(1);

  const row = document.activeElement as HTMLElement;
  fireEvent.keyDown(row, { key: "Enter" });
  expect(shortcutRecording.active).toBe(true);
  fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
  await vi.waitFor(() => expect(document.activeElement?.closest("[data-keymap-id]")).toBe(row));
});
