import { describe, expect, it } from "vitest";

import type { CalendarEvent } from "../../events/event.types";
import { findStackOwner, getEventHorizontalStyle } from "./timeGridGeometry";
import { countEventsOutsideVisibleHours, layoutDayEvents } from "./timeGridLayout";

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

  it("assigns overlapping events to separate columns", () => {
    const date = new Date(2026, 11, 5);
    const events: CalendarEvent[] = [
      {
        id: "one",
        title: "One",
        startsAt: new Date(2026, 11, 5, 9).toISOString(),
        endsAt: new Date(2026, 11, 5, 10).toISOString(),
      },
      {
        id: "two",
        title: "Two",
        startsAt: new Date(2026, 11, 5, 9, 30).toISOString(),
        endsAt: new Date(2026, 11, 5, 10, 30).toISOString(),
      },
    ];

    expect(layoutDayEvents(date, events).map((item) => item.column)).toEqual([0, 1]);
    expect(layoutDayEvents(date, events).map((item) => item.columnCount)).toEqual([2, 2]);
  });

  it("splits two identical time ranges into equal columns", () => {
    const date = new Date(2026, 11, 5);
    const events: CalendarEvent[] = [
      {
        id: "a",
        title: "A",
        startsAt: new Date(2026, 11, 5, 9).toISOString(),
        endsAt: new Date(2026, 11, 5, 10).toISOString(),
      },
      {
        id: "b",
        title: "B",
        startsAt: new Date(2026, 11, 5, 9).toISOString(),
        endsAt: new Date(2026, 11, 5, 10).toISOString(),
      },
    ];

    expect(
      layoutDayEvents(date, events).map(({ event, column, columnCount, columnSpan }) => ({
        id: event.id,
        column,
        columnCount,
        columnSpan,
      })),
    ).toEqual([
      { id: "a", column: 0, columnCount: 2, columnSpan: 1 },
      { id: "b", column: 1, columnCount: 2, columnSpan: 1 },
    ]);
  });

  it("gives three or more fully overlapping events predictable, equal-width columns", () => {
    const date = new Date(2026, 11, 5);
    const events: CalendarEvent[] = ["a", "b", "c", "d"].map((id) => ({
      id,
      title: id,
      startsAt: new Date(2026, 11, 5, 9).toISOString(),
      endsAt: new Date(2026, 11, 5, 10).toISOString(),
    }));

    const layout = layoutDayEvents(date, events);

    expect(layout.map(({ column }) => column)).toEqual([0, 1, 2, 3]);
    expect(layout.every(({ columnCount }) => columnCount === 4)).toBe(true);
    expect(layout.every(({ columnSpan }) => columnSpan === 1)).toBe(true);
  });

  it("keeps hidden events out of visible overlap layout", () => {
    const date = new Date(2026, 11, 5);
    const events: CalendarEvent[] = [
      {
        id: "hidden",
        title: "Hidden",
        startsAt: new Date(2026, 11, 5, 6).toISOString(),
        endsAt: new Date(2026, 11, 5, 7).toISOString(),
      },
      {
        id: "partial",
        title: "Partial",
        startsAt: new Date(2026, 11, 5, 7, 30).toISOString(),
        endsAt: new Date(2026, 11, 5, 9).toISOString(),
      },
      {
        id: "visible",
        title: "Visible",
        startsAt: new Date(2026, 11, 5, 8, 30).toISOString(),
        endsAt: new Date(2026, 11, 5, 10).toISOString(),
      },
    ];

    expect(layoutDayEvents(date, events, workingHours)).toMatchObject([
      { event: { id: "partial" }, startMinute: 450, column: 0, columnCount: 2 },
      { event: { id: "visible" }, startMinute: 510, column: 1, columnCount: 2 },
    ]);
  });

  it("counts hidden overnight and multi-day events once across displayed days", () => {
    const days = [new Date(2026, 11, 5), new Date(2026, 11, 6), new Date(2026, 11, 7)];
    const events: CalendarEvent[] = [
      {
        id: "overnight",
        title: "Overnight",
        startsAt: new Date(2026, 11, 5, 19).toISOString(),
        endsAt: new Date(2026, 11, 6, 9).toISOString(),
      },
      {
        id: "multi-day",
        title: "Multi-day",
        startsAt: new Date(2026, 11, 5, 9).toISOString(),
        endsAt: new Date(2026, 11, 7, 10).toISOString(),
      },
      {
        id: "all-day",
        title: "All day",
        allDay: true,
        startsAt: "2026-12-05",
        endsAt: "2026-12-06",
      },
    ];

    expect(countEventsOutsideVisibleHours(days, events, workingHours)).toBe(2);
  });
});

describe("overlapping event geometry", () => {
  const date = new Date(2026, 11, 5);
  const at = (id: string, start: number, end: number): CalendarEvent => ({
    id,
    title: id,
    startsAt: new Date(2026, 11, 5, 0, start * 60).toISOString(),
    endsAt: new Date(2026, 11, 5, 0, end * 60).toISOString(),
  });

  function place(events: CalendarEvent[], range = workingHours) {
    return layoutDayEvents(date, events, range).map((item) => {
      const style = getEventHorizontalStyle(item);

      return { ...item, left: parseFloat(style.left), width: parseFloat(style.width) };
    });
  }

  const byId = (events: CalendarEvent[]) =>
    Object.fromEntries(
      place(events).map(({ event, left, width }) => [event.id, [left, width].map(Math.round)]),
    );

  const cases = {
    single: [at("a", 9, 10)],
    identical: [at("a", 9, 10), at("b", 9, 10)],
    partial: [at("a", 9, 11), at("b", 10, 12)],
    nested: [at("a", 9, 13), at("b", 10, 12), at("c", 10.5, 11)],
    chained: [at("a", 9, 11), at("b", 10, 12), at("c", 11, 13)],
    independent: [at("a", 9, 10), at("b", 9, 10), at("c", 14, 15)],
    dense: ["a", "b", "c", "d", "e"].map((id) => at(id, 9, 10)),
    reused: [at("a", 8, 9.1), at("b", 9, 11), at("c", 9.1, 11), at("d", 9.5, 10)],
  };

  it.each(Object.entries(cases))(
    "keeps %s events inside the day with an exposed leading strip",
    (_, events) => {
      const items = place(events);

      expect(items).toHaveLength(events.length);

      for (const item of items) {
        const step = 100 / (item.columnCount + 1);

        expect(item.left).toBeGreaterThanOrEqual(0);
        expect(item.width).toBeGreaterThan(0);
        expect(item.left + item.width).toBeLessThanOrEqual(100.000001);

        const covering = items.filter(
          (other) =>
            other.column > item.column &&
            other.startMinute < item.endMinute &&
            other.endMinute > item.startMinute,
        );

        for (const other of covering) {
          expect(other.left).toBeGreaterThanOrEqual(item.left + step - 0.000001);
        }
      }
    },
  );

  it.each(Object.entries(cases))("orders %s events independently of input order", (_, events) => {
    expect(place([...events].reverse())).toEqual(place(events));
  });

  it("resolves each leading strip of a dense group to its own event", () => {
    const items = layoutDayEvents(date, cases.dense, workingHours);
    const step = 100 / 6;

    expect(
      items.map((_, column) => findStackOwner(items, (column + 0.5) * step, 9.5 * 60)?.event.id),
    ).toEqual(["a", "b", "c", "d", "e"]);
    expect(findStackOwner(items, 50, 8 * 60)).toBeNull();
  });

  it("keeps non-overlapping events at full width", () => {
    expect(byId([at("a", 9, 10), at("b", 10, 11)])).toEqual({ a: [0, 100], b: [0, 100] });
    expect(byId(cases.independent)).toMatchObject({ c: [0, 100] });
  });

  it("overlaps half of the neighbouring column", () => {
    expect(byId(cases.identical)).toEqual({ a: [0, 67], b: [33, 67] });
  });

  it("expands into columns that are free for the whole event", () => {
    const events = [at("long", 9, 13), at("a", 9, 10), at("b", 9, 10), at("late", 11, 12)];

    expect(byId(events)).toEqual({ long: [0, 50], a: [25, 50], b: [50, 50], late: [25, 75] });
  });

  it("ignores events outside the visible hours", () => {
    const events = [at("a", 9, 10), at("early", 6, 7), at("night", 21, 22)];

    expect(byId(events)).toEqual({ a: [0, 100] });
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
