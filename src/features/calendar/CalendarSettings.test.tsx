import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SIDEBAR_STORAGE_KEY } from "../../app/layouts/sidebarLayout";
import { SESSION_STORAGE_KEY } from "../../app/session/session";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";
import type { Preferences } from "../../app/preferences/preferences";
import { createMemoryEventRepository } from "../events/repositories/memoryEventRepository";
import { CalendarScreen } from "./CalendarScreen";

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

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve)));

function store(patch: Partial<Preferences>) {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1, ...patch }));
}

const stored = () =>
  JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? "{}") as Partial<Preferences>;

const sidebarLayout = () =>
  JSON.parse(localStorage.getItem(SIDEBAR_STORAGE_KEY) ?? "{}") as {
    width?: number;
    collapsed?: boolean;
  };

async function setup() {
  render(
    <PreferencesProvider>
      <CalendarScreen repository={createMemoryEventRepository()} />
    </PreferencesProvider>,
  );
  await flush();
}

function stubCompact() {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

function press(key: string, init: KeyboardEventInit = {}, target: Element | Window = window) {
  fireEvent.keyDown(target, {
    key,
    shiftKey: key.length === 1 && key !== key.toLowerCase(),
    ...init,
  });
}

async function choose(label: string, option: string) {
  fireEvent.keyDown(screen.getByRole("combobox", { name: label }), { key: "Enter" });
  fireEvent.keyDown(await screen.findByRole("option", { name: option }), { key: "Enter" });
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
}

const section = (name: string) =>
  fireEvent.click(
    within(screen.getByRole("navigation", { name: "Settings sections" })).getByRole("button", {
      name,
    }),
  );
const shell = () => document.querySelector<HTMLElement>(".app-shell")!;
const nav = () => screen.getByRole("navigation", { name: "Sidebar navigation" });
const status = () => screen.getByRole("button", { name: "Vim keyboard mode" }).textContent;

function pick(label: string, option: string) {
  fireEvent.click(
    within(screen.getByRole("group", { name: label })).getByRole("button", { name: option }),
  );
}

describe("sidebar panels", () => {
  it("persists calendar pinch, snapping and week-number settings immediately", async () => {
    await setup();
    fireEvent.click(within(nav()).getByRole("button", { name: "Settings" }));

    section("Calendar");
    await choose("Pinch gesture", "Switch calendar views");
    fireEvent.click(screen.getByRole("switch", { name: "Snap to period" }));
    fireEvent.click(screen.getByRole("switch", { name: "Show ISO week numbers" }));

    expect(stored()).toMatchObject({
      calendarZoomMode: "semantic",
      calendarScrollSnap: true,
      showWeekNumbers: false,
    });
    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
    expect(document.querySelectorAll(".month-view__week-number")).toHaveLength(0);
  });

  it("replaces the sidebar contents without a dialog and keeps the calendar visible", async () => {
    await setup();

    expect(
      within(nav()).getByRole("button", { name: "Calendar" }).getAttribute("aria-current"),
    ).toBe("page");

    fireEvent.click(within(nav()).getByRole("button", { name: "Settings" }));

    expect(screen.getByRole("region", { name: "Settings" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("region", { name: "Month calendar" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Mini calendar" })).toBeNull();
    expect(
      within(nav()).getByRole("button", { name: "Settings" }).getAttribute("aria-current"),
    ).toBe("page");

    section("Keyboard");
    expect(screen.getByRole("region", { name: "Other shortcuts" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Settings" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
    expect(screen.getByRole("region", { name: "Mini calendar" })).toBeTruthy();
  });

  it("starts on the calendar panel every launch and keeps the panel out of storage", async () => {
    await setup();
    fireEvent.click(within(nav()).getByRole("button", { name: "Settings" }));

    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).not.toContain("settings");
    cleanup();
    await setup();

    expect(screen.getByRole("region", { name: "Mini calendar" })).toBeTruthy();
  });

  it("persists date format immediately and displays it in event dates", async () => {
    await setup();
    fireEvent.click(within(nav()).getByRole("button", { name: "Settings" }));
    await choose("Date format", "YYYY-MM-DD");
    expect(stored().dateFormat).toBe("YYYY-MM-DD");
    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
    press("a");
    expect(screen.getByLabelText<HTMLInputElement>("Starts date").value).toBe("2026-12-07");
  });

  it("opens changelog from About and returns to Settings", async () => {
    await setup();
    fireEvent.click(within(nav()).getByRole("button", { name: "Settings" }));
    section("About");
    fireEvent.click(screen.getByRole("button", { name: "Changelog" }));
    expect(screen.getByRole("region", { name: "Changelog" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back to settings" }));
    expect(screen.getByRole("region", { name: "Settings" })).toBeTruthy();
    await waitFor(() => expect(document.activeElement?.id).toBe("settings-about-changelog"));
  });

  it("expands a collapsed desktop sidebar when a panel opens", async () => {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, JSON.stringify({ collapsed: true, width: 300 }));
    await setup();
    expect(shell().dataset.sidebarVisible).toBe("false");

    press(",", { ctrlKey: true });

    expect(shell().dataset.sidebarVisible).toBe("true");
    expect(screen.getByRole("region", { name: "Settings" })).toBeTruthy();
    expect(sidebarLayout().width).toBe(300);
  });

  it("opens Settings from the shortcut while Vim mode is off", async () => {
    store({ vimEnabled: false });
    await setup();

    press("j");
    press(",", { ctrlKey: true });

    expect(screen.getByRole("region", { name: "Settings" })).toBeTruthy();
    expect(status()).toBe("Vim off");
  });

  it("ignores the shortcut in text fields and for the wrong platform modifier", async () => {
    await setup();
    press(",", { metaKey: true });
    expect(screen.queryByRole("region", { name: "Settings" })).toBeNull();

    press("a");
    const title = screen.getByLabelText("Event title");
    press(",", { ctrlKey: true }, title);
    expect(screen.queryByRole("region", { name: "Settings" })).toBeNull();
  });

  it("opens Shortcuts and Settings from the command line", async () => {
    await setup();

    for (const [name, region] of [
      ["settings", "Settings"],
      ["help", "Other shortcuts"],
    ]) {
      press(":");
      fireEvent.change(screen.getByLabelText("Calendar command"), { target: { value: name } });
      fireEvent.keyDown(screen.getByLabelText("Calendar command"), { key: "Enter" });
      expect(screen.getByRole("region", { name: region })).toBeTruthy();
    }
  });

  it("opens Keyboard from a nested Settings page and clears the stale subpage", async () => {
    await setup();
    fireEvent.click(within(nav()).getByRole("button", { name: "Settings" }));
    section("About");
    fireEvent.click(screen.getByRole("button", { name: "Changelog" }));
    expect(screen.getByRole("region", { name: "Changelog" })).toBeTruthy();

    press("?");

    expect(screen.getByRole("heading", { level: 3, name: "Keyboard" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Settings" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Changelog" })).toBeNull();
    expect(screen.getByRole("region", { name: "Other shortcuts" })).toBeTruthy();
  });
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

describe("session restoration", () => {
  const selected = () =>
    document.querySelector('[aria-label="Mini calendar"] [aria-pressed="true"]')?.ariaLabel;
  const storeSession = (selectedDate: string) =>
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ version: 1, selectedDate }));
  const session = () => localStorage.getItem(SESSION_STORAGE_KEY);

  it("resumes the last selected date with the startup view", async () => {
    store({ restoreSession: true, startupView: "week" });
    storeSession("2026-03-29");
    await setup();

    expect(selected()).toContain("29.03.2026");
    expect(screen.getByRole("region", { name: "Week calendar" })).toBeTruthy();
  });

  it("starts today while restoration is off", async () => {
    storeSession("2026-03-29");
    await setup();

    expect(selected()).toContain("07.12.2026");
    expect(session()).toContain("2026-03-29");
  });

  it("starts today when the session is malformed", async () => {
    store({ restoreSession: true });
    localStorage.setItem(SESSION_STORAGE_KEY, "{");
    await setup();

    expect(selected()).toContain("07.12.2026");
  });

  it("writes the date once after rapid navigation", async () => {
    store({ restoreSession: true });
    await setup();
    const write = vi.spyOn(Storage.prototype, "setItem");
    const writes = () => write.mock.calls.filter(([key]) => key === SESSION_STORAGE_KEY);

    for (let step = 0; step < 5; step += 1) press("l");
    expect(writes()).toHaveLength(0);
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 600)));

    expect(writes()).toHaveLength(1);
    expect(session()).toContain("2026-12-12");
  });
});

describe("interface font", () => {
  const stored = () => JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? "{}") as object;

  it("applies and persists a font without changing the color mode", async () => {
    store({ appearance: "dark" });
    await setup();
    expect(document.documentElement.dataset.font).toBe("system");
    press(",", { ctrlKey: true });
    section("Appearance");

    await choose("Interface font", "JetBrains Mono");

    expect(document.documentElement.dataset.font).toBe("jetbrains-mono");
    expect(document.documentElement.dataset.theme).toBe("dark");

    expect(stored()).toMatchObject({
      font: "jetbrains-mono",
      appearance: "dark",
    });
  });
});

describe("preferences in the interface", () => {
  it("applies and persists disabled animations without touching other appearance", async () => {
    store({ appearance: "dark", font: "jetbrains-mono" });
    await setup();
    expect(document.documentElement.dataset.motion).toBe("balanced");

    press(",", { ctrlKey: true });
    section("Appearance");
    pick("Animations", "Off");

    expect(document.documentElement.dataset.motion).toBe("off");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.dataset.font).toBe("jetbrains-mono");
    expect(stored()).toMatchObject({
      motion: "off",
      appearance: "dark",
      font: "jetbrains-mono",
    });
  });

  it("applies and persists the color mode immediately", async () => {
    await setup();
    expect(document.documentElement.dataset.theme).toBe("system");

    press(",", { ctrlKey: true });
    section("Appearance");
    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(stored().appearance).toBe("dark");
  });

  it("switches time labels between 24-hour and 12-hour display", async () => {
    store({ startupView: "week" });
    await setup();

    expect(screen.getAllByText("13:00").length).toBeGreaterThan(0);

    press(",", { ctrlKey: true });
    pick("Time format", "12-hour");

    expect(screen.getAllByText("1:00 PM").length).toBeGreaterThan(0);
    expect(screen.queryByText("13:00")).toBeNull();
    expect(stored().timeFormat).toBe("12h");
  });

  it("starts weeks on Sunday when configured", async () => {
    await setup();
    const headers = () =>
      Array.from(
        screen
          .getByRole("region", { name: "Month calendar" })
          .querySelectorAll("[data-pager-current] .month-view__weekdays span"),
      ).map((node) => node.textContent);

    expect(headers()).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);

    press(",", { ctrlKey: true });
    section("Calendar");
    await choose("First day of week", "Sunday");

    expect(headers()).toEqual(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
    expect(stored().firstDayOfWeek).toBe("sunday");
  });

  it("applies the default duration to new events only", async () => {
    store({ eventDuration: 30 });
    await setup();

    press("a");

    expect(screen.getByLabelText<HTMLInputElement>("Starts time").value).toBe("09:00");
    expect(screen.getByLabelText<HTMLInputElement>("Ends time").value).toBe("09:30");
  });

  it("uses the startup view, and the last used view when asked", async () => {
    store({ startupView: "week" });
    await setup();
    expect(screen.getByRole("region", { name: "Week calendar" })).toBeTruthy();
    cleanup();

    store({ startupView: "last", lastView: 4 });
    await setup();
    expect(screen.getByRole("region", { name: "4 day calendar" })).toBeTruthy();

    press("d");
    expect(stored().lastView).toBe("day");
  });

  it("does not navigate when the startup preference changes", async () => {
    await setup();
    press(",", { ctrlKey: true });
    section("Calendar");
    await choose("Startup view", "Day");

    expect(stored().startupView).toBe("day");
    expect(screen.getByRole("region", { name: "Month calendar" })).toBeTruthy();
  });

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

describe("compact layout", () => {
  it("opens one Settings page without a sidebar and leaves layout preferences alone", async () => {
    stubCompact();
    localStorage.setItem(SIDEBAR_STORAGE_KEY, JSON.stringify({ collapsed: true, width: 300 }));
    await setup();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));

    expect(screen.getAllByRole("region", { name: "Settings" })).toHaveLength(1);
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(sidebarLayout().collapsed).toBe(true);

    section("Keyboard");
    expect(screen.getAllByRole("region", { name: "Other shortcuts" })).toHaveLength(1);

    press("Escape");
    expect(screen.queryByRole("region", { name: "Other shortcuts" })).toBeNull();
    expect(screen.getByRole("region", { name: "Month calendar" })).toBeTruthy();
  });

  it("keeps the calendar mounted behind the page", async () => {
    stubCompact();
    await setup();
    const calendar = screen.getByRole("region", { name: "Month calendar" });

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByRole("main", { hidden: true })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));

    expect(screen.getByRole("region", { name: "Month calendar" })).toBe(calendar);
  });

  it("shows the status area for the command line and hides it when idle", async () => {
    stubCompact();
    await setup();
    const footer = () => document.querySelector<HTMLElement>(".app-shell__statusbar")!;
    expect(footer().dataset.active).toBe("false");

    press(":");
    expect(footer().dataset.active).toBe("true");
    expect(within(footer()).getByLabelText("Calendar command")).toBeTruthy();

    press("Escape", {}, screen.getByLabelText("Calendar command"));
    expect(footer().dataset.active).toBe("false");

    press("V");
    expect(footer().dataset.active).toBe("true");
    press("Escape");

    press("3");
    expect(footer().dataset.active).toBe("true");
  });
});
