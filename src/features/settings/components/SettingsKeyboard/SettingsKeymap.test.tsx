import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../../../app/preferences/PreferencesProvider";
import { PREFERENCES_STORAGE_KEY } from "../../../../app/preferences/preferences";
import { shortcutRecording } from "../../../../app/keyboard/recordingState";
import { SettingsKeymap } from "./SettingsKeymap";
import { KEYMAP_TARGET_EVENT } from "./keymapEdits";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function setup(profile: "standard" | "vim" = "standard") {
  render(
    <PreferencesProvider>
      <SettingsKeymap profile={profile} />
    </PreferencesProvider>,
  );
}

function choose(trigger: string, item: string | RegExp) {
  const button = screen.getByRole("button", { name: trigger });

  fireEvent.pointerDown(button, { button: 0, ctrlKey: false, pointerType: "mouse" });
  fireEvent.click(screen.getByRole("menuitem", { name: item }));
}

const stored = () =>
  (
    JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? "{}") as {
      keymap?: Record<string, Record<string, string[]>>;
    }
  ).keymap;

const recorder = (action: string) =>
  screen.getByRole("textbox", { name: `Press the new shortcut for ${action}` });

function chord(action: string, init: KeyboardEventInit) {
  fireEvent.click(screen.getByRole("button", { name: `Add shortcut for ${action}` }));
  fireEvent.keyDown(recorder(action), init);
  fireEvent.keyUp(recorder(action), init);
}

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

it("shows the conflict beside the row and only replaces after confirmation, atomically", () => {
  setup();
  chord("New event at the cursor", { key: "ArrowLeft" });

  expect(stored()).toBeUndefined();
  const alert = screen.getByRole("alert");
  expect(alert.textContent).toContain("is assigned to Previous day");

  fireEvent.click(within(alert).getByRole("button", { name: "Replace" }));
  expect(stored()?.standard).toEqual({
    "event.create": ["Mod+n", "ArrowLeft"],
    "calendar.previousDay": [],
  });
  expect(screen.getByRole("button", { name: "Assign a shortcut to Previous day" })).toBeTruthy();
});

it("cancels a conflict with Escape without leaking it to the settings panel", () => {
  setup();
  const leaked = vi.fn();
  window.addEventListener("keydown", leaked);
  chord("New event at the cursor", { key: "ArrowLeft" });
  leaked.mockClear();

  fireEvent.keyDown(within(screen.getByRole("alert")).getByRole("button", { name: "Replace" }), {
    key: "Escape",
  });

  window.removeEventListener("keydown", leaked);
  expect(leaked).not.toHaveBeenCalled();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(stored()).toBeUndefined();
});

it("refuses reserved system combinations", () => {
  setup();
  chord("New event at the cursor", { key: "q", ctrlKey: true });

  const alert = screen.getByRole("alert");
  expect(alert.textContent).toContain("reserved");
  expect(within(alert).queryByRole("button", { name: "Replace" })).toBeNull();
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

it("resets a whole profile only after confirmation and disables reset without overrides", async () => {
  setup();
  const options = () =>
    fireEvent.pointerDown(screen.getByRole("button", { name: "Keybinding options" }), {
      button: 0,
      ctrlKey: false,
    });
  const closed = () => vi.waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

  options();
  expect(
    screen
      .getByRole("menuitem", { name: /^Reset Standard shortcuts/ })
      .getAttribute("aria-disabled"),
  ).toBe("true");
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  await closed();

  chord("New event at the cursor", { key: "j", ctrlKey: true });
  choose("Keybinding options", /^Reset Standard shortcuts/);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(stored()?.standard?.["event.create"]).toEqual(["Mod+n", "Mod+j"]);
  await closed();

  choose("Keybinding options", /^Reset Standard shortcuts/);
  fireEvent.click(screen.getByRole("button", { name: "Reset" }));
  expect(stored()?.standard).toEqual({});
  await vi.waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Keybinding options" })),
  );
});

it("drops recording and conflict states when the filter changes", () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: "Add shortcut for Next day" }));
  expect(shortcutRecording.active).toBe(true);
  choose("Filter", "Unassigned");
  expect(shortcutRecording.active).toBe(false);

  fireEvent.click(screen.getByRole("button", { name: "Clear filter" }));
  chord("Next day", { key: "k", ctrlKey: true });
  expect(screen.getByRole("alert")).toBeTruthy();
  choose("Filter", "Customized");
  expect(screen.queryByRole("alert")).toBeNull();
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
