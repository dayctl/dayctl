import { describe, expect, it } from "vitest";
import type { CalendarEvent } from "../../events/event.types";

import { layoutDayEvents } from "./timeGridLayout";

const workingHours = { startMinute: 480, endMinute: 1200 };

describe("layoutDayEvents", () => {
  it("draws an event that ends when it starts", () => {
    const day = new Date(2026, 11, 17);
    const at = new Date(2026, 11, 17, 9).toISOString();
    const instant: CalendarEvent = {
      id: "instant",
      calendarId: "calendar",
      title: "Reminder",
      startsAt: at,
      endsAt: at,
    };

    expect(layoutDayEvents(day, [instant], workingHours)).toHaveLength(1);
  });

  it("clips overnight events to each day and excludes all-day events", () => {
    const date = new Date(2026, 11, 5);
    const events: CalendarEvent[] = [
      {
        id: "overnight",
        title: "Overnight",
        startsAt: new Date(2026, 11, 4, 23).toISOString(),
        endsAt: new Date(2026, 11, 5, 1).toISOString(),
      },
      {
        id: "all-day",
        title: "All day",
        allDay: true,
        startsAt: "2026-12-05",
        endsAt: "2026-12-06",
      },
    ];

    expect(layoutDayEvents(date, events)).toMatchObject([
      { event: { id: "overnight" }, startMinute: 0, endMinute: 60 },
    ]);
  });
});

describe("layoutDayEvents with repeated lists", () => {
  it("lays out a replaced event object by its new times", () => {
    const day = new Date(2026, 11, 17);
    const original: CalendarEvent = {
      id: "moved",
      calendarId: "calendar",
      title: "Moved",
      startsAt: new Date(2026, 11, 17, 9).toISOString(),
      endsAt: new Date(2026, 11, 17, 10).toISOString(),
    };
    const moved: CalendarEvent = {
      ...original,
      startsAt: new Date(2026, 11, 18, 9).toISOString(),
      endsAt: new Date(2026, 11, 18, 10).toISOString(),
    };

    expect(layoutDayEvents(day, [original])).toHaveLength(1);
    expect(layoutDayEvents(day, [original])).toHaveLength(1);
    expect(layoutDayEvents(day, [moved])).toHaveLength(0);
  });

  it("skips malformed and inverted intervals on every call", () => {
    const day = new Date(2026, 11, 17);
    const broken: CalendarEvent = {
      id: "broken",
      calendarId: "calendar",
      title: "Broken",
      startsAt: "not a date",
      endsAt: new Date(2026, 11, 17, 10).toISOString(),
    };
    const inverted: CalendarEvent = {
      ...broken,
      id: "inverted",
      startsAt: new Date(2026, 11, 17, 11).toISOString(),
    };

    for (let pass = 0; pass < 2; pass += 1) {
      expect(layoutDayEvents(day, [broken, inverted])).toHaveLength(0);
    }
  });
});
