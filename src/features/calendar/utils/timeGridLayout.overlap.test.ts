import { describe, expect, it } from "vitest";
import type { CalendarEvent } from "../../events/event.types";
import { findStackOwner, getEventHorizontalStyle } from "./timeGridGeometry";
import { layoutDayEvents } from "./timeGridLayout";

const workingHours = { startMinute: 480, endMinute: 1200 };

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
