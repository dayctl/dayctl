import { expect, it } from "vitest";

import { buildTimelineItems, findVisibleItems, layoutTimelineItems } from "./timelineLayout";
import type { TimelineGroup } from "./timelineLayout";

const event = (id: string) => ({
  id,
  title: id,
  startsAt: "2026-01-05T09:00:00.000Z",
  endsAt: "2026-01-05T10:00:00.000Z",
});

const groups: TimelineGroup[] = ["a", "b"].map((key) => ({
  key,
  date: new Date(2026, 0, 5),
  rows: [1, 2].map((index) => ({ event: event(`${key}${index}`), occurrenceDate: new Date() })),
}));

it("flattens groups into headings and events with the spacing between them", () => {
  const items = buildTimelineItems(groups);

  expect(items.map((item) => item.key)).toEqual(["heading:a", "a1", "a2", "heading:b", "b1", "b2"]);
  expect(items.map((item) => item.gap)).toEqual([4, 2, 12, 4, 2, 0]);
});

it("uses measured heights and estimates the rest from measured averages", () => {
  const items = buildTimelineItems(groups);
  const layout = layoutTimelineItems(
    items,
    new Map([
      ["a1", 30],
      ["a2", 50],
    ]),
  );

  expect(layout.offsets[2]).toBe(20 + 4 + 30 + 2);
  expect(layout.offsets[3] - layout.offsets[2]).toBe(50 + 12);
  expect(layout.offsets[5] - layout.offsets[4]).toBe(40 + 2);
});

it("finds the items that intersect a range", () => {
  const items = buildTimelineItems(groups);
  const layout = layoutTimelineItems(items, new Map());

  expect(findVisibleItems(layout, 0, 1)).toEqual({ start: 0, end: 1 });
  expect(findVisibleItems(layout, layout.offsets[2] + 1, layout.offsets[3] - 1)).toEqual({
    start: 2,
    end: 3,
  });
  expect(findVisibleItems(layout, 0, layout.total)).toEqual({ start: 0, end: items.length });
  expect(findVisibleItems(layout, layout.total + 100, layout.total + 200).start).toBe(items.length);
});
