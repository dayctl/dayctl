import { describe, expect, it } from "vitest";
import type { CalendarEvent } from "../../events/event.types";
import { localDateTimeToIso } from "../../events/utils/eventDate";
import { proposeEvent } from "./calendarManipulation";
import type { CalendarEventSource } from "./calendarManipulation";
import { getAutoScrollStep } from "./timeGridDrag";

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

describe("auto-scroll", () => {
  it("scrolls faster nearer an edge and not in the middle", () => {
    expect(getAutoScrollStep(300, 100, 600)).toBe(0);
    expect(getAutoScrollStep(590, 100, 600)).toBeGreaterThan(getAutoScrollStep(560, 100, 600));
    expect(getAutoScrollStep(100, 100, 600)).toBe(-12);
  });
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
