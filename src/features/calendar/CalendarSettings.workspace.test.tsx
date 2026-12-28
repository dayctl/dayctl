import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SIDEBAR_STORAGE_KEY } from "../../app/layouts/sidebarLayout";

import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

import { setup, press, section, shell, nav, status } from "./CalendarSettings.testSupport";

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

describe("escape and focus", () => {
  it("cancels a visual selection before closing the panel and then restores focus", async () => {
    await setup();
    press(",", { ctrlKey: true });
    press("V");
    expect(status()).toBe("VISUAL LINE");

    press("Escape");
    expect(status()).toBe("NORMAL");
    expect(screen.getByRole("region", { name: "Settings" })).toBeTruthy();

    press("Escape");
    expect(screen.queryByRole("region", { name: "Settings" })).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(document.getElementById("main-content")),
    );
  });

  it("lets an open event editor own Escape and keeps its draft", async () => {
    await setup();
    press(",", { ctrlKey: true });
    press("a");
    fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Draft" } });

    press("Escape", {}, screen.getByLabelText("Event title"));

    expect(screen.getByRole("region", { name: "Settings" })).toBeTruthy();
  });

  it("blocks panel navigation while an event editor is open", async () => {
    await setup();
    press("a");

    press(",", { ctrlKey: true });
    press("?");

    expect(screen.queryByRole("region", { name: "Settings" })).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>("Event title").value).toBe("");
  });
});

describe("preferences workspace", () => {
  const current = () =>
    within(screen.getByRole("navigation", { name: "Settings sections" }))
      .getAllByRole("button")
      .find((button) => button.getAttribute("aria-current") === "page")?.textContent;

  it("shows each section and remembers it for the session", async () => {
    await setup();
    press(",", { ctrlKey: true });
    expect(current()).toBe("General");
    expect(screen.queryByRole("button", { name: "Updates" })).toBeNull();

    for (const [name, control] of [
      ["General", "Date format"],
      ["Appearance", "Color mode"],
      ["Calendar", "Default calendar"],
      ["Keyboard", "Keymap"],
      ["About", null],
    ] as const) {
      section(name);
      expect(screen.getByRole("heading", { level: 3, name })).toBeTruthy();
      if (control) expect(screen.getByLabelText(control)).toBeTruthy();
    }

    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
    fireEvent.click(within(nav()).getByRole("button", { name: "Settings" }));
    expect(current()).toBe("About");
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).not.toContain("about");
  });

  it("keeps calendar keys away from preference controls but lets Escape close", async () => {
    await setup();
    press(",", { ctrlKey: true });
    section("Keyboard");
    const calendar = screen.getByRole("region", { name: "Month calendar" });
    const before = calendar.innerHTML;
    const toggle = within(screen.getByRole("group", { name: "Keymap" })).getByRole("button", {
      name: "Vim",
    });

    for (const key of ["l", "L", "a", ":", "V"]) press(key, {}, toggle);

    expect(calendar.innerHTML).toBe(before);
    expect(screen.queryByLabelText("Event title")).toBeNull();
    expect(screen.queryByLabelText("Calendar command")).toBeNull();
    expect(status()).toBe("NORMAL");

    press("Escape", {}, toggle);
    expect(screen.queryByRole("region", { name: "Settings" })).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(document.getElementById("main-content")),
    );
  });

  it("switches between the section list and a section", async () => {
    await setup();
    press(",", { ctrlKey: true });
    const panel = screen.getByRole("region", { name: "Settings" });
    expect(panel.dataset.view).toBe("list");

    section("Calendar");
    expect(panel.dataset.view).toBe("detail");
    fireEvent.click(screen.getByRole("button", { name: "Back to settings" }));
    expect(panel.dataset.view).toBe("list");
  });

  it("keeps the selected date, view and calendar node while preferences are open", async () => {
    await setup();
    press("w");
    press("l");
    const calendar = screen.getByRole("region", { name: "Week calendar" });
    const selected = () =>
      document.querySelector('[aria-label="Mini calendar"] [aria-pressed="true"]')?.ariaLabel;
    const date = selected();

    press(",", { ctrlKey: true });
    expect(shell().dataset.sidebarWorkspace).toBe("true");
    expect(screen.queryByRole("separator", { name: "Resize sidebar" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));

    expect(shell().dataset.sidebarWorkspace).toBe("false");
    expect(screen.getByRole("region", { name: "Week calendar" })).toBe(calendar);
    expect(selected()).toBe(date);
  });
});
