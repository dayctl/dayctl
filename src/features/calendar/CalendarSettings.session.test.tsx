import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SIDEBAR_STORAGE_KEY } from "../../app/layouts/sidebarLayout";
import { SESSION_STORAGE_KEY } from "../../app/session/session";

import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

import { store, sidebarLayout, setup, press, section } from "./CalendarSettings.testSupport";
import { stubCompactLayout } from "./CalendarScreen.testSupport";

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

describe("compact layout", () => {
  it("opens one Settings page without a sidebar and leaves layout preferences alone", async () => {
    stubCompactLayout();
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
    stubCompactLayout();
    await setup();
    const calendar = screen.getByRole("region", { name: "Month calendar" });

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByRole("main", { hidden: true })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));

    expect(screen.getByRole("region", { name: "Month calendar" })).toBe(calendar);
  });

  it("shows the status area for the command line and hides it when idle", async () => {
    stubCompactLayout();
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
