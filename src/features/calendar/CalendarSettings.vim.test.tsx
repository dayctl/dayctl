import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

import { store, stored, setup, press, section, status } from "./CalendarSettings.testSupport";

beforeEach(() => {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 7, 9));
});

afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  await new Promise((resolve) => setTimeout(resolve));
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("preferences in the interface", () => {
  it("keeps the Keymap selector and the status bar toggle in sync and persisted", async () => {
    await setup();
    press(",", { ctrlKey: true });
    section("Keyboard");
    const keymap = () =>
      within(screen.getByRole("group", { name: "Keymap" })).getByRole("button", { pressed: true })
        .textContent;
    expect(keymap()).toContain("Vim");

    fireEvent.click(screen.getByRole("button", { name: "Vim keyboard mode" }));
    expect(status()).toBe("Vim off");
    expect(stored().vimEnabled).toBe(false);
    expect(keymap()).toContain("Standard");

    fireEvent.click(screen.getByRole("button", { name: "Vim keyboard mode" }));
    expect(keymap()).toContain("Vim");
    expect(stored().vimEnabled).toBe(true);
  });

  it("cancels pending sequences, selections and the command line when Vim turns off", async () => {
    await setup();
    const toggle = () => fireEvent.click(screen.getByRole("button", { name: "Vim keyboard mode" }));

    press("V");
    press("3");
    expect(status()).toBe("VISUAL LINE");
    toggle();
    expect(status()).toBe("Vim off");
    toggle();
    expect(status()).toBe("NORMAL");
    expect(document.querySelector("[data-keyboard-pending]")?.textContent).toBe("");

    press(":");
    expect(screen.getByLabelText("Calendar command")).toBeTruthy();
    toggle();
    expect(screen.queryByLabelText("Calendar command")).toBeNull();
    toggle();
    expect(screen.queryByLabelText("Calendar command")).toBeNull();
    expect(status()).toBe("NORMAL");
  });

  it("keeps ordinary keys available while Vim mode is off", async () => {
    store({ vimEnabled: false });
    await setup();

    press("a");

    expect(screen.queryByLabelText("Event title")).toBeNull();
  });
});
