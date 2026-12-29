// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { getCalendarVisibleRange, isSameCalendarVisibleRange } from "./calendarViewport";

function setBounds(element: HTMLElement, left: number, width: number) {
  element.getBoundingClientRect = () => new DOMRect(left, 0, width, 400);
}

describe("calendar viewport range", () => {
  it("includes meaningful partial day columns and selects the center reference date", () => {
    const root = document.createElement("div");
    const pager = document.createElement("div");
    const page = document.createElement("div");
    pager.className = "time-grid__body-pager";
    setBounds(pager, 100, 500);
    page.dataset.pagerPage = "";
    page.dataset.pagerFirstDate = "2026-12-07";
    page.dataset.pagerDayCount = "7";
    page.dataset.pagerColumns = "7";
    setBounds(page, 20, 700);
    for (const [date, left] of [
      ["2026-12-07", 20],
      ["2026-12-08", 100],
      ["2026-12-09", 200],
      ["2026-12-10", 300],
      ["2026-12-11", 400],
      ["2026-12-12", 500],
      ["2026-12-13", 600],
    ] as const) {
      const day = document.createElement("div");
      day.className = "time-grid__day";
      day.dataset.date = date;
      setBounds(day, left, 100);
      page.append(day);
    }
    pager.append(page);
    root.append(pager);

    expect(getCalendarVisibleRange(root)).toMatchObject({
      startDate: "2026-12-07",
      endDate: "2026-12-12",
      referenceDate: new Date("2026-12-10T00:00"),
    });
  });

  it("does not churn state for the same visible range", () => {
    const range = {
      startDate: "2026-12-07",
      endDate: "2026-12-12",
      referenceDate: new Date("2026-12-09T00:00"),
    };
    expect(
      isSameCalendarVisibleRange(range, { ...range, referenceDate: new Date(range.referenceDate) }),
    ).toBe(true);
    expect(isSameCalendarVisibleRange(range, null)).toBe(false);
  });

  it("uses the displayed month instead of leading days from the previous month", () => {
    const root = document.createElement("div");
    const pager = document.createElement("div");

    pager.className = "month-view__pager";
    setBounds(pager, 0, 700);

    const page = document.createElement("div");

    page.dataset.pagerPage = "";
    page.dataset.pagerDate = "2027-01-01";
    page.dataset.pagerCurrent = "true";
    page.dataset.pagerFirstDate = "2026-12-27";
    page.dataset.pagerDayCount = "42";
    page.dataset.pagerColumns = "7";

    setBounds(page, 0, 700);

    for (const date of ["2026-12-30", "2027-01-06"]) {
      const day = document.createElement("div");

      day.className = "month-view__day";
      day.dataset.date = date;

      setBounds(day, 300, 100);
      page.append(day);
    }

    pager.append(page);
    root.append(pager);

    expect(getCalendarVisibleRange(root)?.referenceDate).toEqual(new Date(2027, 0, 1));
  });

  it("uses the dominant month during continuous scrolling", () => {
    const root = document.createElement("div");
    const pager = document.createElement("div");

    pager.className = "month-view__pager";
    setBounds(pager, 0, 700);

    for (const [date, left] of [
      ["2024-05-01", -450],
      ["2024-06-01", 250],
    ] as const) {
      const page = document.createElement("div");

      page.dataset.pagerPage = "";
      page.dataset.pagerDate = date;
      page.dataset.pagerFirstDate = date === "2024-05-01" ? "2024-04-29" : "2024-05-27";
      page.dataset.pagerDayCount = date === "2024-05-01" ? "35" : "42";
      page.dataset.pagerColumns = "7";

      setBounds(page, left, 700);

      const day = document.createElement("div");

      day.className = "month-view__day";
      day.dataset.date = date;

      setBounds(day, left + 500, 100);

      page.append(day);
      pager.append(page);
    }

    root.append(pager);

    expect(getCalendarVisibleRange(root)?.referenceDate).toEqual(new Date(2024, 5, 1));
  });
});
