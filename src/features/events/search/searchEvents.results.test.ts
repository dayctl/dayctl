import { describe, expect, it } from "vitest";
import type { CalendarEvent } from "../event.types";
import { searchEvents } from "./searchEvents";
import { event } from "./searchEvents.testSupport";

describe("searchEvents", () => {
  it("preserves all-day event dates", () => {
    const original: CalendarEvent = {
      id: "1",
      calendarId: "local-personal",
      title: "Holiday",
      allDay: true,
      startsAt: "2026-12-24",
      endsAt: "2026-12-25",
    };

    const [result] = searchEvents([original], "holiday");

    expect(result.item).toBe(original);
    expect(result.item.startsAt).toBe("2026-12-24");
    expect(result.item.endsAt).toBe("2026-12-25");
    expect(result.item.allDay).toBe(true);
  });

  it("returns no results for an empty query", () => {
    const events = [event("1", "Meeting")];

    expect(searchEvents(events, "")).toEqual([]);
    expect(searchEvents(events, "   ")).toEqual([]);
  });

  it("returns no results when nothing matches", () => {
    expect(searchEvents([event("1", "Meeting")], "holiday")).toEqual([]);
  });

  it("limits the number of results", () => {
    const events = Array.from({ length: 30 }, (_, index) => event(String(index), "Meeting"));

    expect(searchEvents(events, "meeting")).toHaveLength(20);

    expect(searchEvents(events, "meeting", 5)).toHaveLength(5);
  });

  it("enforces the maximum result limit", () => {
    const events = Array.from({ length: 150 }, (_, index) => event(String(index), "Meeting"));

    expect(searchEvents(events, "meeting", 1000)).toHaveLength(100);
  });

  it.each([0, -1, NaN, Infinity])("rejects invalid limit %s", (limit) => {
    expect(searchEvents([event("1", "Meeting")], "meeting", limit)).toEqual([]);
  });

  it("returns deterministic results for equal scores", () => {
    const events = [event("3", "Meeting"), event("1", "Meeting"), event("2", "Meeting")];

    expect(searchEvents(events, "meeting").map(({ item }) => item.id)).toEqual(["1", "2", "3"]);
  });

  it("orders equally relevant events by upcoming date then recent past", () => {
    const now = Date.parse("2026-12-09T12:00:00.000Z");
    const events = [
      event("old", "Meeting", {
        startsAt: "2020-01-01T09:00:00.000Z",
        endsAt: "2020-01-01T10:00:00.000Z",
      }),
      event("later", "Meeting", {
        startsAt: "2026-12-12T09:00:00.000Z",
        endsAt: "2026-12-12T10:00:00.000Z",
      }),
      event("soon", "Meeting", {
        startsAt: "2026-12-10T09:00:00.000Z",
        endsAt: "2026-12-10T10:00:00.000Z",
      }),
      event("recent", "Meeting", {
        startsAt: "2026-12-08T09:00:00.000Z",
        endsAt: "2026-12-08T10:00:00.000Z",
      }),
    ];

    expect(searchEvents(events, "meeting", 20, now).map(({ item }) => item.id)).toEqual([
      "soon",
      "later",
      "recent",
      "old",
    ]);
  });

  it("does not mutate the source event array", () => {
    const events = Object.freeze([
      Object.freeze(event("2", "Weekly meeting")),
      Object.freeze(event("1", "Meeting")),
    ]);

    searchEvents(events, "meeting");

    expect(events.map(({ id }) => id)).toEqual(["2", "1"]);
  });
});
