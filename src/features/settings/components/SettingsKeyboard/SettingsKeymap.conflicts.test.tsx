import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { shortcutRecording } from "../../../../app/keyboard/recordingState";

import { setup, choose, stored, recorder } from "./SettingsKeymap.testSupport";

function chord(action: string, init: KeyboardEventInit) {
  fireEvent.click(screen.getByRole("button", { name: `Add shortcut for ${action}` }));
  fireEvent.keyDown(recorder(action), init);
  fireEvent.keyUp(recorder(action), init);
}

afterEach(() => {
  cleanup();
  localStorage.clear();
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
