import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SIDEBAR_STORAGE_KEY } from "../../app/layouts/sidebarLayout";

import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

import {
  store,
  stored,
  sidebarLayout,
  setup,
  press,
  choose,
  section,
  shell,
  nav,
  status,
} from "./CalendarSettings.testSupport";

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
