import { describe, expect, it } from "vitest";

import type { CalendarEvent } from "../event.types";
import { eventOccursOnDate, getEventsForDay, indexEventsByDate } from "./eventRange";

const date = new Date(2026, 11, 5, 12);

describe("event ranges", () => {
  it("includes all-day dates through their exclusive end boundary", () => {
    const event: CalendarEvent = {
      id: "all-day",
      title: "Conference",
      allDay: true,
      startsAt: "2026-12-04",
      endsAt: "2026-12-06",
    };

    expect(eventOccursOnDate(event, new Date(2026, 11, 4))).toBe(true);
    expect(eventOccursOnDate(event, date)).toBe(true);
    expect(eventOccursOnDate(event, new Date(2026, 11, 6))).toBe(false);
  });

  it("includes overnight timed events on each overlapping date, excluding end midnight", () => {
    const event: CalendarEvent = {
      id: "overnight",
      title: "Overnight",
      startsAt: new Date(2026, 11, 4, 23).toISOString(),
      endsAt: new Date(2026, 11, 6, 0).toISOString(),
    };

    expect(eventOccursOnDate(event, new Date(2026, 11, 4))).toBe(true);
    expect(eventOccursOnDate(event, date)).toBe(true);
    expect(eventOccursOnDate(event, new Date(2026, 11, 6))).toBe(false);
  });

  it("sorts all-day events before timed events", () => {
    const events: CalendarEvent[] = [
      {
        id: "timed",
        title: "Timed",
        startsAt: new Date(2026, 11, 5, 8).toISOString(),
        endsAt: new Date(2026, 11, 5, 9).toISOString(),
      },
      {
        id: "all-day",
        title: "All day",
        allDay: true,
        startsAt: "2026-12-05",
        endsAt: "2026-12-06",
      },
    ];

    expect(getEventsForDay(events, date).map((event) => event.id)).toEqual(["all-day", "timed"]);
  });

  it("indexes bounded all-day, overnight, midnight-ending, and instant events once", () => {
    const dates = [new Date(2026, 11, 4), new Date(2026, 11, 5), new Date(2026, 11, 6)];
    const events: CalendarEvent[] = [
      {
        id: "all-day",
        title: "All day",
        allDay: true,
        startsAt: "2026-12-04",
        endsAt: "2026-12-06",
      },
      {
        id: "overnight",
        title: "Overnight",
        startsAt: new Date(2026, 11, 4, 23).toISOString(),
        endsAt: new Date(2026, 11, 6).toISOString(),
      },
      {
        id: "instant",
        title: "Instant",
        startsAt: new Date(2026, 11, 5, 12).toISOString(),
        endsAt: new Date(2026, 11, 5, 12).toISOString(),
      },
    ];

    const indexed = indexEventsByDate(events, dates);

    expect(indexed.byDate.get("2026-12-04")?.map(({ id }) => id)).toEqual(["all-day", "overnight"]);
    expect(indexed.byDate.get("2026-12-05")?.map(({ id }) => id)).toEqual([
      "all-day",
      "overnight",
      "instant",
    ]);
    expect(indexed.byDate.get("2026-12-06")).toEqual([]);
    expect(indexed.events.map(({ id }) => id)).toEqual(events.map(({ id }) => id));
  });
});
