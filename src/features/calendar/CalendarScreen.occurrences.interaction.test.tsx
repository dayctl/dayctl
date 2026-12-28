import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

import "./CalendarScreen.testSupport";
import {
  SERIES,
  standup,
  setup,
  flush,
  press,
  chips,
  eventTitle,
} from "./CalendarScreen.occurrences.testSupport";

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 7, 12));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("recurring occurrence interaction", () => {
  it("opens details with the effective schedule and editing actions", async () => {
    await setup();

    fireEvent.click(chips(`${SERIES}/20261208T090000`)[0]);

    const dialog = await screen.findByRole("dialog", { name: "Event details" });
    expect(dialog.textContent).toContain("Standup");
    expect(dialog.textContent).toContain("Repeating event");
    expect(dialog.textContent).toContain("Room 4");
    expect(dialog.textContent).toContain("Daily sync");
    expect(screen.getByRole("button", { name: /^Edit/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Delete/ })).toBeTruthy();
  });

  it("marks a changed occurrence in its details", async () => {
    await setup();
    fireEvent.click(screen.getByRole("button", { name: "Next period" }));
    await flush();

    fireEvent.click(chips(`${SERIES}/20261215T090000`)[0]);

    expect((await screen.findByRole("dialog", { name: "Event details" })).textContent).toContain(
      "changed occurrence",
    );
  });

  it("selects by keyboard and asks for a scope before deleting, while copy does nothing", async () => {
    const { repository } = await setup({ occurrences: [standup("2026-12-08")] });
    const update = vi.spyOn(repository, "update");
    const remove = vi.spyOn(repository, "delete");
    const create = vi.spyOn(repository, "create");
    document
      .querySelectorAll<HTMLElement>('[data-pager-current] button[data-gesture="event"]')
      .forEach((chip) => {
        vi.spyOn(chip, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 100, 140, 28));
      });
    const root = document.querySelector<HTMLElement>(".calendar-gestures")!;
    vi.spyOn(root, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 900, 700));
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 900 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 700 });

    press("f");
    const target = [...document.querySelectorAll("[data-event-hint]")].find(
      (item) =>
        item.closest("[data-event-id]")?.getAttribute("data-event-id") ===
        `${SERIES}/20261208T090000`,
    );
    press(target?.getAttribute("data-event-hint") ?? "");
    press("x");

    expect(await screen.findByRole("radio", { name: "This event" })).toHaveProperty(
      "checked",
      true,
    );
    expect(screen.getByRole("radio", { name: "This and following events" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "All events" })).toBeTruthy();
    press("Escape");
    press("y");
    press("p");

    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it("makes an occurrence draggable like an ordinary event", async () => {
    await setup();

    const chip = chips(`${SERIES}/20261208T090000`)[0];
    const ordinary = [...chips()].find((item) => eventTitle(item) === "Review");

    expect(chip.dataset.draggable).toBe("true");
    expect(ordinary?.dataset.draggable).toBe("true");
  });
});

describe("viewer time zone", () => {
  it("reloads ranges for the new zone and keeps one entry per occurrence", async () => {
    const zone = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions");
    zone.mockReturnValue({ timeZone: "Europe/Prague" } as Intl.ResolvedDateTimeFormatOptions);
    const { listRange } = await setup();
    expect(listRange.mock.calls.every(([range]) => range.timeZone === "Europe/Prague")).toBe(true);
    const calls = listRange.mock.calls.length;

    zone.mockReturnValue({
      timeZone: "America/Los_Angeles",
    } as Intl.ResolvedDateTimeFormatOptions);
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await flush();

    const afterChange = listRange.mock.calls.slice(calls);
    expect(afterChange.length).toBeGreaterThan(0);
    expect(afterChange.every(([range]) => range.timeZone === "America/Los_Angeles")).toBe(true);
    expect(chips(`${SERIES}/20261208T090000`)).toHaveLength(1);
    zone.mockRestore();
  });
});
