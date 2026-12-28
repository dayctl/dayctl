import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { setup, press, status, draftColumns, prepareTests } from "./CalendarKeyboard.testSupport";

prepareTests();

describe("visual selection", () => {
  it("keeps a 15-minute selection compact and shows both endpoints", async () => {
    await setup();
    press("v");

    const preview = document.querySelector<HTMLElement>(
      '[data-pager-current] .time-grid__selection[data-first="true"]',
    );

    expect(preview?.getAttribute("data-compact")).toBe("true");
    expect(preview?.textContent).toContain("09:00 – 09:15");
    expect(preview?.textContent).not.toContain("New event");
    press("Escape");
  });

  it("builds a timed range forward across days and opens the editor with it", async () => {
    const { create } = await setup();

    press("v2l7j");
    expect(draftColumns()).toEqual(["2026-12-07", "2026-12-08", "2026-12-09"]);
    const preview = document.querySelector<HTMLElement>(
      '[data-pager-current] .time-grid__selection[data-first="true"]',
    );
    expect(preview?.textContent).toContain("50h");
    expect(preview?.textContent).not.toContain("New event");
    expect(document.querySelector(".time-grid__cursor")?.getAttribute("data-visible")).toBe(
      "false",
    );
    expect(create).not.toHaveBeenCalled();

    press("a");

    expect(screen.getByLabelText<HTMLInputElement>("Starts time").value).toBe("09:00");
    expect(screen.getByLabelText<HTMLInputElement>("Ends time").value).toBe("11:00");
    expect(screen.getByLabelText("Event title")).toBe(document.activeElement);
    expect(
      document.querySelector("[data-pager-current] .time-grid__selection[data-event-draft]")
        ?.textContent,
    ).toContain("New event");
    expect(create).not.toHaveBeenCalled();
  });

  it("extends backwards from the cursor and reverses direction", async () => {
    await setup();

    press("v2h");
    expect(draftColumns()).toEqual(["2026-12-05", "2026-12-06"]);
    press("4l");
    expect(draftColumns()).toEqual(["2026-12-07", "2026-12-08", "2026-12-09"]);
    press("Enter");

    expect(screen.getByLabelText<HTMLInputElement>("Starts time").value).toBe("09:00");
    expect(screen.getByLabelText<HTMLInputElement>("Ends time").value).toBe("09:15");
  });

  it("keeps a selection that crosses a period boundary", async () => {
    await setup([], "d");

    press("v");
    press("]");
    press("a");

    expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
      "false",
    );
    expect(screen.getByLabelText<HTMLInputElement>("Starts time").value).toBe("09:00");
  });

  it("selects whole days with Visual Line and creates an all-day draft", async () => {
    const { create } = await setup();

    press("V4l");
    expect(document.querySelector(".calendar-draft-chip")?.textContent).not.toContain("New event");
    press("a");

    expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    const draft = document.querySelector<HTMLElement>(
      "[data-pager-current] .calendar-draft-chip[data-event-draft]",
    );
    expect(draft).toMatchObject({
      dataset: { date: "2026-12-07", endDate: "2026-12-11" },
    });
    expect(draft?.style.gridColumn).toBe("1 / 6");
    expect(document.querySelector(".calendar-draft-chip[data-event-draft]")?.textContent).toContain(
      "New event",
    );
    expect(create).not.toHaveBeenCalled();
  });

  it("selects calendar dates across rows in Month", async () => {
    await setup([], "m");

    press("vj");
    expect(document.querySelectorAll("[data-pager-current] .month-view__draft").length).toBe(2);
    expect(
      [...document.querySelectorAll<HTMLElement>("[data-pager-current] .month-view__draft")].map(
        (segment) => [segment.dataset.date, segment.dataset.endDate, segment.style.gridColumn],
      ),
    ).toEqual([
      ["2026-12-07", "2026-12-13", "1 / 8"],
      ["2026-12-14", "2026-12-14", "1 / 2"],
    ]);
    press("a");

    expect(screen.getByRole("switch", { name: "All day" }).getAttribute("aria-checked")).toBe(
      "true",
    );
  });

  it("cancels with Escape without writing and restores Normal mode", async () => {
    const { create, update } = await setup();

    press("v3l");
    press("Escape");

    expect(status()).toBe("NORMAL");
    expect(draftColumns()).toEqual([]);
    expect(create).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it("cancels when the view changes", async () => {
    await setup();

    press("v2l");
    fireEvent.click(screen.getByRole("button", { name: "Month" }));

    expect(status()).toBe("NORMAL");
    expect(document.querySelectorAll(".calendar-draft-chip")).toHaveLength(0);
  });

  it("returns to Normal mode when the draft editor is dismissed", async () => {
    await setup();

    press("v2l");
    press("a");
    expect(status()).toBe("INSERT");
    fireEvent.keyDown(screen.getByLabelText("Event title"), { key: "Escape" });

    expect(status()).toBe("NORMAL");
    expect(draftColumns()).toHaveLength(3);

    press("Escape");

    expect(status()).toBe("NORMAL");
    expect(draftColumns()).toEqual([]);
  });
});
