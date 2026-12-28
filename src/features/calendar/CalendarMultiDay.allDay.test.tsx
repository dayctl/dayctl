import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderView, mouse, drag, submit, prepareTests } from "./CalendarMultiDay.testSupport";

const cell = (selector: string, date: string) =>
  document.querySelector<HTMLElement>(`[data-pager-current] ${selector}[data-date="${date}"]`)!;

prepareTests();

describe("all-day creation", () => {
  it("creates a date-only range with an exclusive end from the all-day row", async () => {
    const { repository } = await renderView("w");

    drag(
      cell('[data-gesture="allday"]', "2026-12-08"),
      0,
      cell('[data-gesture="allday"]', "2026-12-10"),
      0,
    );

    expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(
      [
        ...document.querySelectorAll<HTMLElement>(".time-grid__all-day-draft .calendar-draft-chip"),
      ].map((element) => [element.dataset.date, element.dataset.endDate, element.style.gridColumn]),
    ).toEqual([["2026-12-08", "2026-12-10", "2 / 5"]]);

    await submit("Conference");

    expect((await repository.list())[0]).toMatchObject({
      allDay: true,
      startsAt: "2026-12-08",
      endsAt: "2026-12-11",
    });
  });

  it("selects chronologically across week rows in the month view", async () => {
    const { repository } = await renderView("m");

    drag(
      cell('[data-gesture="day"]', "2026-12-09"),
      0,
      cell('[data-gesture="day"]', "2026-12-14"),
      0,
    );

    expect(
      [...document.querySelectorAll<HTMLElement>(".month-view__draft")].map((segment) => [
        segment.dataset.date,
        segment.dataset.endDate,
        segment.style.gridColumn,
      ]),
    ).toEqual([
      ["2026-12-09", "2026-12-13", "3 / 8"],
      ["2026-12-14", "2026-12-14", "1 / 2"],
    ]);

    await submit("Holiday");

    expect((await repository.list())[0]).toMatchObject({
      allDay: true,
      startsAt: "2026-12-09",
      endsAt: "2026-12-15",
    });
  });

  it("does not turn a plain click on a month day into a range", async () => {
    await renderView("m");

    fireEvent.pointerDown(cell('[data-gesture="day"]', "2026-12-09"), mouse(0));
    fireEvent.pointerUp(cell('[data-gesture="day"]', "2026-12-09"), mouse(0));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelectorAll(".calendar-draft-chip")).toHaveLength(0);
  });
});
