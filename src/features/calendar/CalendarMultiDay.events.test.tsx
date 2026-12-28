import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CreateEventInput } from "../events/event.types";

import { localDateTimeToIso } from "../events/utils/eventDate";

import {
  flush,
  renderView,
  body,
  column,
  mockGeometry,
  drag,
  prepareTests,
} from "./CalendarMultiDay.testSupport";

const trip: CreateEventInput = {
  title: "Trip",
  startsAt: localDateTimeToIso("2026-12-07", "10:00"),
  endsAt: localDateTimeToIso("2026-12-09", "14:00"),
};

prepareTests();

describe("multi-day events", () => {
  it("exposes the start handle only on the first segment and the end handle on the last", async () => {
    await renderView("w", [trip]);

    const handles = [...document.querySelectorAll(`${body} [data-gesture="resize"]`)].map(
      (handle) => `${handle.getAttribute("data-edge")}:${handle.getAttribute("data-date")}`,
    );

    expect(handles.sort()).toEqual(["end:2026-12-09", "start:2026-12-07"]);
  });

  it("moves the whole event when a continuation segment is dragged, in one update", async () => {
    const { repository, update } = await renderView("w", [trip]);
    mockGeometry();

    const middle = document.querySelector<HTMLElement>(
      `${body} [data-gesture="event"][data-date="2026-12-08"]`,
    )!;

    drag(middle, 0, column("2026-12-10"), 0);
    await flush();

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(update).toHaveBeenCalledTimes(1);
    expect((await repository.list())[0]).toMatchObject({
      startsAt: localDateTimeToIso("2026-12-09", "10:00"),
      endsAt: localDateTimeToIso("2026-12-11", "14:00"),
    });

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await flush();

    expect((await repository.list())[0]).toMatchObject({
      startsAt: trip.startsAt,
      endsAt: trip.endsAt,
    });
  });

  it("resizes the end across days and refuses an inverted range", async () => {
    const { repository, update } = await renderView("w", [trip]);
    mockGeometry();

    const handle = document.querySelector<HTMLElement>(
      `${body} [data-gesture="resize"][data-edge="end"]`,
    )!;

    drag(handle, 840, column("2026-12-11"), 360);
    await flush();

    expect((await repository.list())[0].endsAt).toBe(localDateTimeToIso("2026-12-11", "06:00"));

    const start = document.querySelector<HTMLElement>(
      `${body} [data-gesture="resize"][data-edge="start"]`,
    )!;

    update.mockClear();
    drag(start, 600, column("2026-12-12"), 600);
    await flush();

    expect(update).not.toHaveBeenCalled();
  });
});
