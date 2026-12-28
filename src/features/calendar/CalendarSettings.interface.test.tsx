import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

import { store, stored, setup, press, choose, section } from "./CalendarSettings.testSupport";

function pick(label: string, option: string) {
  fireEvent.click(
    within(screen.getByRole("group", { name: label })).getByRole("button", { name: option }),
  );
}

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
});
