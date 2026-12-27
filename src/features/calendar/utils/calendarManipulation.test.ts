import { describe, expect, it } from "vitest";

import type { CalendarEvent } from "../../events/event.types";
import { localDateTimeToIso } from "../../events/utils/eventDate";
import { canGrab, getGrabOffset, proposeEvent, resolveManipulation } from "./calendarManipulation";
import type { CalendarEventSource } from "./calendarManipulation";
import { getAutoScrollStep } from "./timeGridDrag";

const timed: CalendarEvent = {
  id: "timed",
  title: "Review",
  startsAt: localDateTimeToIso("2026-12-31", "23:00"),
  endsAt: localDateTimeToIso("2027-01-01", "00:30"),
};
const allDay: CalendarEvent = {
  id: "all",
  title: "Trip",
  allDay: true,
  startsAt: "2028-02-28",
  endsAt: "2028-03-01",
};
const gapDate = ["2027-03-14", "2027-03-28"].find(
  (date) => new Date(`${date}T02:30`).getHours() !== 2,
);
const move: CalendarEventSource = {
  kind: "move",
  event: timed,
  type: "slot",
  date: "2026-12-31",
  grabOffset: 30,
};

describe("proposeEvent", () => {
  it("keeps the grab offset and duration of an overnight event", () => {
    expect(proposeEvent(move, { type: "slot", date: "2027-01-02", minute: 637 })).toMatchObject({
      startsAt: localDateTimeToIso("2027-01-02", "10:00"),
      endsAt: localDateTimeToIso("2027-01-02", "11:30"),
    });
  });

  it("rejects a missing target and a target of another kind", () => {
    expect(proposeEvent(move, null)).toBeNull();
    expect(proposeEvent(move, { type: "allday", date: "2027-01-02", minute: 0 })).toBeNull();
  });

  it("moves all-day events by calendar days with an exclusive end", () => {
    const source = { ...move, event: allDay, type: "day" as const, date: "2028-02-29" };

    expect(proposeEvent(source, { type: "day", date: "2028-03-01", minute: 0 })).toMatchObject({
      allDay: true,
      startsAt: "2028-02-29",
      endsAt: "2028-03-02",
    });
  });

  it("resizes one boundary and never below the snap interval", () => {
    const end = { ...move, kind: "resize-end" as const };
    const start = { ...move, kind: "resize-start" as const };

    expect(proposeEvent(end, { type: "slot", date: "2027-01-01", minute: 61 })).toMatchObject({
      startsAt: timed.startsAt,
      endsAt: localDateTimeToIso("2027-01-01", "01:00"),
    });
    expect(proposeEvent(start, { type: "slot", date: "2027-01-01", minute: 30 })).toBeNull();
  });

  it("allows timed dragging from any segment", () => {
    expect(canGrab(timed, "move", "slot")).toBe(true);
    expect(canGrab(timed, "resize-end", "slot")).toBe(true);
    expect(canGrab(timed, "resize-end", "day")).toBe(false);
  });

  it("keeps the grabbed point when moving from a continuation segment", () => {
    const grab = { date: "2027-01-01", minute: 15 };
    const source = { ...move, date: grab.date, grabOffset: getGrabOffset(timed, grab) };

    expect(source.grabOffset).toBe(15 + 60);
    expect(proposeEvent(source, { type: "slot", date: "2027-01-05", minute: 15 })).toMatchObject({
      startsAt: localDateTimeToIso("2027-01-04", "23:00"),
      endsAt: localDateTimeToIso("2027-01-05", "00:30"),
    });
  });

  it.runIf(gapDate)("rejects a move onto a nonexistent local time", () => {
    const gap = { ...move, grabOffset: 0 };

    expect(proposeEvent(gap, { type: "slot", date: gapDate!, minute: 150 })).toBeNull();
  });
});

describe("moving from any segment", () => {
  const week: CalendarEvent = {
    id: "week",
    title: "Trip",
    startsAt: localDateTimeToIso("2026-12-07", "10:00"),
    endsAt: localDateTimeToIso("2026-12-09", "14:00"),
  };
  const source = (date: string, minute: number): CalendarEventSource => ({
    kind: "move",
    event: week,
    type: "slot",
    date,
    grabOffset: getGrabOffset(week, { date, minute }),
  });
  const target = { type: "slot" as const, date: "2026-12-14", minute: 600 };

  it.each([
    ["first", "2026-12-07", 600, "2026-12-14", "10:00"],
    ["intermediate", "2026-12-08", 0, "2026-12-13", "20:00"],
    ["final", "2026-12-09", 840, "2026-12-12", "06:00"],
  ])("keeps the grab point on the %s segment", (_, date, minute, startDate, startTime) => {
    const moved = proposeEvent(source(date, minute), target);

    expect(moved?.startsAt).toBe(localDateTimeToIso(startDate, startTime));
    expect(Date.parse(moved!.endsAt) - Date.parse(moved!.startsAt)).toBe(
      Date.parse(week.endsAt) - Date.parse(week.startsAt),
    );
  });

  it("places the start so the grabbed point lands under the pointer", () => {
    const moved = proposeEvent(source("2026-12-08", 0), { ...target, minute: 0 });

    expect(moved?.startsAt).toBe(localDateTimeToIso("2026-12-13", "10:00"));
  });

  it("preserves the day span of an all-day event grabbed on any day", () => {
    const trip: CalendarEvent = {
      id: "trip",
      title: "Trip",
      allDay: true,
      startsAt: "2026-12-07",
      endsAt: "2026-12-10",
    };
    const grabbed: CalendarEventSource = {
      kind: "move",
      event: trip,
      type: "allday",
      date: "2026-12-09",
      grabOffset: 0,
    };

    expect(proposeEvent(grabbed, { type: "allday", date: "2026-12-12", minute: 0 })).toMatchObject({
      allDay: true,
      startsAt: "2026-12-10",
      endsAt: "2026-12-13",
    });
  });
});

describe("cross-day resize", () => {
  const event: CalendarEvent = {
    id: "e",
    title: "Review",
    startsAt: localDateTimeToIso("2026-12-07", "20:00"),
    endsAt: localDateTimeToIso("2026-12-07", "22:00"),
  };
  const resize = (kind: "resize-start" | "resize-end"): CalendarEventSource => ({
    kind,
    event,
    type: "slot",
    date: "2026-12-07",
    grabOffset: 0,
  });

  it("extends the end past midnight and across dates, keeping the start", () => {
    expect(
      proposeEvent(resize("resize-end"), { type: "slot", date: "2026-12-09", minute: 600 }),
    ).toMatchObject({
      startsAt: event.startsAt,
      endsAt: localDateTimeToIso("2026-12-09", "10:00"),
    });
  });

  it("extends the start into an earlier day, keeping the end", () => {
    expect(
      proposeEvent(resize("resize-start"), { type: "slot", date: "2026-12-05", minute: 480 }),
    ).toMatchObject({
      startsAt: localDateTimeToIso("2026-12-05", "08:00"),
      endsAt: event.endsAt,
    });
  });

  it("rolls a boundary at the end of the day to midnight of the next date", () => {
    expect(
      proposeEvent(resize("resize-end"), { type: "slot", date: "2026-12-07", minute: 1440 }),
    ).toMatchObject({ endsAt: localDateTimeToIso("2026-12-08", "00:00") });
  });

  it("rejects an inverted range", () => {
    expect(
      proposeEvent(resize("resize-end"), { type: "slot", date: "2026-12-06", minute: 600 }),
    ).toBeNull();
    expect(
      proposeEvent(resize("resize-start"), { type: "slot", date: "2026-12-08", minute: 0 }),
    ).toBeNull();
  });
});

describe("resolveManipulation", () => {
  const origin = { date: "2026-12-07", minute: 600 };

  it("builds timed and all-day selections and refuses mismatched targets", () => {
    const timed = resolveManipulation(
      { kind: "create", type: "slot", origin },
      { type: "slot", date: "2026-12-08", minute: 660 },
    );
    const allDay = resolveManipulation(
      { kind: "create", type: "day", origin },
      { type: "day", date: "2026-12-05", minute: 0 },
    );
    const mismatch = resolveManipulation(
      { kind: "create", type: "slot", origin },
      { type: "allday", date: "2026-12-08", minute: 0 },
    );

    expect(timed.selection).toMatchObject({
      kind: "timed",
      end: { date: "2026-12-08", minute: 675 },
    });
    expect(allDay.selection).toEqual({
      kind: "all-day",
      startDate: "2026-12-05",
      endDateExclusive: "2026-12-08",
    });
    expect(mismatch.selection).toBeNull();
    expect(
      resolveManipulation({ kind: "create", type: "slot", origin }, null).selection,
    ).toBeNull();
  });
});

describe("auto-scroll", () => {
  it("scrolls faster nearer an edge and not in the middle", () => {
    expect(getAutoScrollStep(300, 100, 600)).toBe(0);
    expect(getAutoScrollStep(590, 100, 600)).toBeGreaterThan(getAutoScrollStep(560, 100, 600));
    expect(getAutoScrollStep(100, 100, 600)).toBe(-12);
  });
});

it("grabs a recurring occurrence like an ordinary event", () => {
  const occurrence = {
    id: "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e/20261209T090000",
    title: "Standup",
    startsAt: "2026-12-09T09:00:00.000Z",
    endsAt: "2026-12-09T10:00:00.000Z",
    occurrence: {
      seriesId: "9f0d7a3e-5a3e-4b8e-9f0d-7a3e5a3e4b8e",
      originalStart: "20261209T090000",
      revision: "1",
      modified: false,
    },
  };

  expect(canGrab(occurrence, "move", "slot")).toBe(true);
  expect(canGrab(occurrence, "resize-start", "slot")).toBe(true);
});

describe("small calendar and snap interval", () => {
  const source = (event: CalendarEvent) => ({
    kind: "move" as const,
    event,
    type: "slot" as const,
    date: "2026-03-28",
    grabOffset: 0,
  });
  const timed: CalendarEvent = {
    id: "timed",
    title: "Timed",
    startsAt: localDateTimeToIso("2026-03-28", "09:20"),
    endsAt: localDateTimeToIso("2026-03-28", "10:50"),
  };

  it("keeps local time and duration when the date changes across a DST boundary", () => {
    const input = proposeEvent(source(timed), { type: "date", date: "2026-03-30", minute: 0 })!;

    expect(input.startsAt).toBe(localDateTimeToIso("2026-03-30", "09:20"));
    expect(Date.parse(input.endsAt) - Date.parse(input.startsAt)).toBe(90 * 60_000);
  });

  it("moves all-day events by date and refuses to resize onto a date", () => {
    const allDay: CalendarEvent = {
      id: "all",
      title: "All",
      allDay: true,
      startsAt: "2026-03-28",
      endsAt: "2026-03-30",
    };
    const target = { type: "date" as const, date: "2026-04-01", minute: 0 };

    expect(proposeEvent({ ...source(allDay), type: "allday" }, target)).toMatchObject({
      startsAt: "2026-04-01",
      endsAt: "2026-04-03",
    });
    expect(proposeEvent({ ...source(timed), kind: "resize-end" }, target)).toBeNull();
  });

  it.each([
    [5, "09:35"],
    [10, "09:40"],
    [15, "09:30"],
    [30, "09:30"],
  ])("snaps to %i minutes", (snap, time) => {
    const target = { type: "slot" as const, date: "2026-03-28", minute: 9 * 60 + 36 };

    expect(proposeEvent(source(timed), target, snap)!.startsAt).toBe(
      localDateTimeToIso("2026-03-28", time),
    );
  });
});
