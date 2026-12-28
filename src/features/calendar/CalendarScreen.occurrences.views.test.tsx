import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PREFERENCES_STORAGE_KEY } from "../../app/preferences/preferences";

import "./CalendarScreen.testSupport";
import {
  SERIES,
  OFFSITE,
  standup,
  fixtures,
  setup,
  flush,
  press,
  chips,
  eventTitle,
} from "./CalendarScreen.occurrences.testSupport";

const titles = () => [...chips()].map(eventTitle);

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

describe("recurring occurrences in the calendar views", () => {
  it("renders a timed occurrence alongside an overlapping ordinary event in Week", async () => {
    await setup();

    const repeating = chips(`${SERIES}/20261208T090000`);
    expect(repeating).toHaveLength(1);
    expect(repeating[0].getAttribute("aria-label")).toMatch(/Standup, .* to .*, repeats$/);
    expect(repeating[0].querySelector("svg.lucide-repeat")).not.toBeNull();
    const ordinary = [...chips()].find((chip) => eventTitle(chip) === "Review");
    expect(ordinary?.querySelector("svg.lucide-repeat")).toBeNull();
    expect(ordinary?.getAttribute("aria-label")).not.toMatch(/repeats/);
  });

  it("renders the moved occurrence where it now is and never at its original date", async () => {
    await setup();
    fireEvent.click(screen.getByRole("button", { name: "Next period" }));
    await flush();

    const moved = chips(`${SERIES}/20261215T090000`);
    expect(moved).toHaveLength(1);
    expect(moved[0].dataset.date).toBe("2026-12-16");
  });

  it("renders the occurrence in Day and in a custom multi-day view", async () => {
    await setup({ view: "d" });
    press("l");
    await flush();
    expect(chips(`${SERIES}/20261208T090000`)).toHaveLength(1);
  });

  it("renders a multi-day all-day occurrence in Month and Week with a repeat icon", async () => {
    await setup({ view: "m" });
    const month = chips(`${OFFSITE}/20261209`);
    expect(month.length).toBeGreaterThan(0);
    expect(month[0].querySelector("svg.lucide-repeat")).not.toBeNull();
    expect(month[0].getAttribute("aria-label")).toContain("repeats");

    press("w");
    await flush();
    expect(
      document.querySelectorAll(`[data-event-id="${OFFSITE}/20261209"]`).length,
    ).toBeGreaterThan(0);
  });

  it("keeps identities stable when paging away and back", async () => {
    await setup();
    const before = [...chips()].map((chip) => chip.dataset.eventId).sort();

    fireEvent.click(screen.getByRole("button", { name: "Next period" }));
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Previous period" }));
    await flush();

    expect([...chips()].map((chip) => chip.dataset.eventId).sort()).toEqual(before);
  });

  it("hides occurrences of a hidden calendar", async () => {
    await setup({ hiddenCalendar: true });

    expect(titles()).not.toContain("Standup");
    expect(titles()).not.toContain("Review");
  });

  it("shows a notice instead of an empty calendar when a series could not be expanded", async () => {
    await setup({
      occurrences: [],
      failures: [
        { seriesId: SERIES, calendarId: "local-personal", kind: "limit", message: "Too many." },
      ],
    });

    expect(await screen.findByText("A recurring event could not be shown.")).toBeTruthy();
    expect(titles()).toContain("Review");
  });

  it("lists each occurrence once in the Timeline, beside ordinary events", async () => {
    await setup();

    for (const id of [
      `${SERIES}/20261208T090000`,
      `${SERIES}/20261215T090000`,
      `${SERIES}/20261222T090000`,
    ]) {
      expect(document.querySelectorAll(`[data-timeline-event="${id}"]`)).toHaveLength(1);
    }
  });
});

describe("Timeline loading of later occurrences", () => {
  const later = standup("2027-04-20");

  it("extends the window in steps and keeps ordinary events without duplicates", async () => {
    const { listRange } = await setup({ occurrences: [...fixtures, later] });
    const timelineIds = () =>
      [...document.querySelectorAll("[data-timeline-event]")].map((node) =>
        node.getAttribute("data-timeline-event"),
      );

    expect(timelineIds()).not.toContain(later.id);
    const requestedBefore = listRange.mock.calls.length;

    fireEvent.click(screen.getByRole("button", { name: "Show later occurrences" }));
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Show later occurrences" }));
    await flush();

    expect(timelineIds()).toContain(later.id);
    expect(new Set(timelineIds()).size).toBe(timelineIds().length);
    expect(timelineIds().length).toBeGreaterThan(3);
    expect(listRange.mock.calls.length).toBeGreaterThan(requestedBefore);
    for (const [range] of listRange.mock.calls) {
      expect(Date.parse(range.endDate) - Date.parse(range.startDate)).toBeLessThanOrEqual(
        366 * 24 * 60 * 60 * 1000,
      );
    }
  });

  it("offers no extension when no series is loaded", async () => {
    await setup({ occurrences: [] });

    expect(screen.queryByRole("button", { name: "Show later occurrences" })).toBeNull();
  });
});
