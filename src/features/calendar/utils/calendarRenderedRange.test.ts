import { describe, expect, it } from "vitest";

import { getRenderedWindow } from "./calendarRenderedRange";

const friday = new Date(2026, 11, 11);

describe("rendered window", () => {
  it("covers the previous, current and next month grids", () => {
    expect(getRenderedWindow(friday, friday, "month", 1)).toEqual({
      startDate: "2026-10-26",
      endDate: "2027-02-01",
    });
  });

  it("follows the configured first day of the week", () => {
    expect(getRenderedWindow(friday, friday, "week", 1)).toEqual({
      startDate: "2026-11-30",
      endDate: "2026-12-21",
    });
    expect(getRenderedWindow(friday, friday, "week", 0)).toEqual({
      startDate: "2026-11-29",
      endDate: "2026-12-20",
    });
  });

  it("covers one page on each side of day and custom day views", () => {
    expect(getRenderedWindow(friday, friday, "day", 1)).toEqual({
      startDate: "2026-12-10",
      endDate: "2026-12-13",
    });
    expect(getRenderedWindow(friday, friday, 3, 1)).toEqual({
      startDate: "2026-12-08",
      endDate: "2026-12-17",
    });
  });

  it("follows the scrolled anchor rather than the selected date", () => {
    const anchor = new Date(2027, 2, 3);

    expect(getRenderedWindow(friday, anchor, 2, 1)).toEqual({
      startDate: "2027-03-01",
      endDate: "2027-03-07",
    });
  });
});
