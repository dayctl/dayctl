import { describe, expect, it } from "vitest";

import { searchEvents } from "./searchEvents";
import { event } from "./searchEvents.testSupport";

describe("searchEvents", () => {
  it("searches event titles", () => {
    const events = [event("1", "Development meeting"), event("2", "Christmas dinner")];

    expect(searchEvents(events, "meeting").map(({ item }) => item.id)).toEqual(["1"]);
  });

  it("matches titles without diacritics", () => {
    const events = [event("1", "Schůzka s klientem")];

    expect(searchEvents(events, "SCHUZKA")).toHaveLength(1);
  });

  it("searches event descriptions", () => {
    const events = [
      event("1", "Review", {
        description: "dayctl development",
      }),
    ];

    expect(searchEvents(events, "dayctl")).toHaveLength(1);
  });

  it("searches event locations", () => {
    const events = [
      event("1", "Meeting", {
        location: "Praha",
      }),
    ];

    expect(searchEvents(events, "praha")).toHaveLength(1);
  });

  it("matches tokens across event fields", () => {
    const events = [
      event("1", "Team meeting", {
        location: "Praha",
        description: "Development planning",
      }),
    ];

    expect(searchEvents(events, "meeting praha development")).toHaveLength(1);
  });

  it("requires every token to match", () => {
    const events = [event("1", "Team meeting")];

    expect(searchEvents(events, "meeting praha")).toEqual([]);
  });

  it("prioritizes title matches over other fields", () => {
    const events = [
      event("1", "Work", {
        description: "Meeting",
      }),
      event("2", "Work", {
        location: "Meeting",
      }),
      event("3", "Meeting"),
    ];

    expect(searchEvents(events, "meeting").map(({ item }) => item.id)).toEqual(["3", "2", "1"]);
  });

  it("searches events across calendars", () => {
    const events = [
      event("1", "Meeting", {
        calendarId: "local-personal",
      }),
      event("2", "Meeting", {
        calendarId: "google-work",
      }),
      event("3", "Meeting", {
        calendarId: "google-personal",
      }),
    ];

    expect(searchEvents(events, "meeting")).toHaveLength(3);
  });

  it("searches past and future events", () => {
    const events = [
      event("1", "Meeting", {
        startsAt: "2020-01-01T09:00:00.000Z",
        endsAt: "2020-01-01T10:00:00.000Z",
      }),
      event("2", "Meeting", {
        startsAt: "2030-01-01T09:00:00.000Z",
        endsAt: "2030-01-01T10:00:00.000Z",
      }),
    ];

    expect(searchEvents(events, "meeting")).toHaveLength(2);
  });
});
