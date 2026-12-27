import { describe, expect, it } from "vitest";

import type { TimeGridView } from "../calendar.types";
import { getDateKey } from "../../../shared/calendarDate";
import {
  getCalendarPeriodLabel,
  getCalendarPeriodTitle,
  getPeriodDays,
  getPeriodPages,
  getVisibleDays,
  movePeriod,
} from "./calendarPeriod";

const keys = (anchor: Date, view: TimeGridView) => getVisibleDays(anchor, view).map(getDateKey);
const views: [TimeGridView, number][] = [
  ["day", 1],
  [2, 2],
  [3, 3],
  [4, 4],
  [5, 5],
  [6, 6],
  ["week", 7],
];

describe("calendar periods", () => {
  it.each(views)("renders and moves the %s view by %i days", (view, count) => {
    const anchor = new Date(2026, 11, 9);

    expect(keys(anchor, view)).toHaveLength(count);
    expect(movePeriod(anchor, view, 1)).toEqual(new Date(2026, 11, 9 + count));
    expect(movePeriod(anchor, view, -1)).toEqual(new Date(2026, 11, 9 - count));
  });

  it("starts custom ranges on the anchor and weeks on Monday", () => {
    const wednesday = new Date(2026, 11, 9);

    expect(keys(wednesday, 3)[0]).toBe("2026-12-09");
    expect(keys(wednesday, "week")[0]).toBe("2026-12-07");
  });

  it("keeps selection separate from adjacent viewport periods", () => {
    const selected = new Date(2026, 11, 9);
    const anchor = new Date(2027, 0, 4);
    const pages = getPeriodPages(selected, anchor, "week");

    expect(pages.map((page) => getDateKey(page.selected))).toEqual([
      "2026-12-09",
      "2026-12-09",
      "2026-12-09",
    ]);
    expect(pages.map((page) => getDateKey(page.anchor))).toEqual([
      "2026-12-28",
      "2027-01-04",
      "2027-01-11",
    ]);
  });

  it("crosses year and leap day boundaries", () => {
    expect(keys(new Date(2026, 11, 30), 4)).toEqual([
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
    ]);
    expect(keys(new Date(2028, 1, 28), 3)).toEqual(["2028-02-28", "2028-02-29", "2028-03-01"]);
    expect(movePeriod(new Date(2028, 0, 31), "month", 1)).toEqual(new Date(2028, 1, 29));
  });

  it.each([new Date(2026, 2, 7), new Date(2026, 2, 28), new Date(2026, 9, 24)])(
    "keeps calendar days across DST around %s",
    (anchor) => {
      const days = getVisibleDays(anchor, 3);

      expect(days.map((day) => day.getHours())).toEqual([0, 0, 0]);
      expect(new Set(days.map(getDateKey)).size).toBe(3);
      expect(movePeriod(movePeriod(anchor, 3, 1), 3, -1)).toEqual(anchor);
    },
  );

  it("formats a range across years", () => {
    const label = getCalendarPeriodLabel(new Date(2026, 11, 31), 2);

    expect(label).toContain("Dec 31, 2026");
    expect(label).toContain("Jan 1, 2027");
  });

  it("builds the week view from the configured first weekday", () => {
    const anchor = new Date(2026, 11, 9);
    const monday = getVisibleDays(anchor, "week", 1).map(getDateKey);
    const sunday = getVisibleDays(anchor, "week", 0).map(getDateKey);

    expect(monday[0]).toBe("2026-12-07");
    expect(sunday[0]).toBe("2026-12-06");
    expect(sunday).toHaveLength(7);
    expect(getVisibleDays(anchor, 3, 0).map(getDateKey)[0]).toBe("2026-12-09");
    expect(movePeriod(anchor, "week", 1)).toEqual(new Date(2026, 11, 16));
  });

  it("generates exactly five weeks for a short month grid", () => {
    const days = getPeriodDays("2026-02-01", "month", 1);

    expect(days).toHaveLength(35);
  });

  it("generates exactly six weeks for a month grid that needs it", () => {
    const days = getPeriodDays("2026-03-01", "month", 1);

    expect(days).toHaveLength(42);
  });

  it("keeps month pager page metadata consistent with the actual rendered week count", () => {
    const februaryPages = getPeriodPages(new Date(2026, 1, 1), new Date(2026, 1, 1), "month", 1);
    const marchPages = getPeriodPages(new Date(2026, 2, 1), new Date(2026, 2, 1), "month", 1);

    expect(februaryPages[1].dayCount).toBe(35);
    expect(marchPages[1].dayCount).toBe(42);
  });

  it.each([
    [new Date(2026, 11, 16), new Date(2026, 11, 16), "December 16", "2026"],
    [new Date(2026, 11, 14), new Date(2026, 11, 20), "December", "2026"],
    [new Date(2026, 10, 30), new Date(2026, 11, 6), "Nov – Dec", "2026"],
    [new Date(2026, 11, 28), new Date(2027, 0, 3), "Dec 2026 – Jan", "2027"],
  ])("splits the period title from its year", (start, end, title, year) => {
    expect(getCalendarPeriodTitle(start, end)).toEqual({ title, year });
  });
});
