import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { localDateTimeToIso } from "../events/utils/eventDate";

import {
  flush,
  renderView,
  column,
  mouse,
  mockGeometry,
  drag,
  submit,
  scrollIntoView,
  prepareTests,
} from "./CalendarMultiDay.testSupport";

const drafts = () => document.querySelectorAll("[data-event-draft]");

prepareTests();

describe("timed multi-day creation", () => {
  it("opens one editor with the full range and draws every segment", async () => {
    const { repository, create } = await renderView("w");
    mockGeometry();

    drag(column("2026-12-07"), 600, column("2026-12-09"), 840);

    expect(document.activeElement).toBe(screen.getByLabelText("Event title"));
    expect(screen.getByLabelText<HTMLInputElement>("Starts time").value).toBe("10:00");
    expect(screen.getByLabelText<HTMLInputElement>("Ends time").value).toBe("14:15");
    expect([...drafts()].map((element) => element.getAttribute("data-date"))).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
    ]);
    expect(create).not.toHaveBeenCalled();
    expect(await repository.list()).toEqual([]);

    await submit("Offsite");

    expect(create).toHaveBeenCalledTimes(1);
    expect((await repository.list())[0]).toMatchObject({
      title: "Offsite",
      startsAt: localDateTimeToIso("2026-12-07", "10:00"),
      endsAt: localDateTimeToIso("2026-12-09", "14:15"),
    });
  });

  it("shows visual selection times and total duration before editing", async () => {
    await renderView("w");
    mockGeometry();

    drag(column("2026-12-07"), 600, column("2026-12-09"), 840, false);

    const preview = document.querySelector<HTMLElement>(
      '[data-pager-current] .time-grid__selection[data-first="true"]',
    );
    expect(preview?.textContent).toContain("10:00 –");
    expect(preview?.textContent).toContain("52h 15m");
    expect(preview?.textContent).not.toContain("New event");

    fireEvent.keyDown(window, { key: "Escape" });
  });

  it("produces the same range when dragging backwards", async () => {
    const { repository } = await renderView("w");
    mockGeometry();

    drag(column("2026-12-09"), 840, column("2026-12-07"), 600);
    await submit("Offsite");

    expect((await repository.list())[0]).toMatchObject({
      startsAt: localDateTimeToIso("2026-12-07", "10:00"),
      endsAt: localDateTimeToIso("2026-12-09", "14:15"),
    });
  });

  it("follows a reversal within one gesture", async () => {
    await renderView("w");
    mockGeometry();

    drag(column("2026-12-08"), 600, column("2026-12-10"), 600, false);
    expect(document.querySelectorAll(".time-grid__selection")).toHaveLength(3);

    document.elementFromPoint = () => column("2026-12-08");
    fireEvent.pointerMove(window, mouse(660, 100));
    expect(document.querySelectorAll(".time-grid__selection")).toHaveLength(1);
    fireEvent.keyDown(window, { key: "Escape" });
  });

  it("requests a single scroll for the draft however many segments it has", async () => {
    await renderView("w");
    mockGeometry();
    scrollIntoView.mockClear();

    drag(column("2026-12-07"), 600, column("2026-12-10"), 840);

    expect(drafts()).toHaveLength(4);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText("Event title"), { target: { value: "Offsite" } });

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(drafts()[0].textContent).toContain("Offsite");
  });

  it("cancels on Escape and on a release outside any column without opening anything", async () => {
    const { create } = await renderView("w");
    mockGeometry();

    drag(column("2026-12-07"), 600, column("2026-12-09"), 840, false);
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.pointerUp(window, mouse(840, 100));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(drafts()).toHaveLength(0);

    drag(column("2026-12-07"), 600, null, 840);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelector(".time-grid__selection")).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it("removes the whole draft when the editor is dismissed", async () => {
    await renderView("w");
    mockGeometry();

    drag(column("2026-12-07"), 600, column("2026-12-09"), 840);
    expect(drafts()).toHaveLength(3);

    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await flush();
    expect(document.querySelector('[data-keyboard-mode="normal"]')).toBeTruthy();
    expect(drafts()).toHaveLength(3);

    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await flush();

    expect(drafts()).toHaveLength(0);
  });
});
