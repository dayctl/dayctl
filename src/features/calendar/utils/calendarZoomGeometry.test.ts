// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { getCalendarFocalDate, getPointerDistance } from "./calendarZoomGeometry";

describe("calendar zoom geometry", () => {
  it("resolves the date under a spanning segment focal point", () => {
    const root = document.createElement("div");
    const bar = document.createElement("button");
    bar.dataset.date = "2027-01-04";
    bar.dataset.rangeStart = "2027-01-04";
    bar.dataset.rangeEnd = "2027-01-07";
    bar.getBoundingClientRect = () => ({ left: 100, right: 500, width: 400 }) as DOMRect;
    root.append(bar);
    const outside = document.createElement("button");
    let hit: Element = bar;
    const original = Object.getOwnPropertyDescriptor(document, "elementFromPoint");
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => hit,
    });
    try {
      expect(getCalendarFocalDate(root, { x: 450, y: 10 }, new Date(2027, 0, 1))).toEqual(
        new Date(2027, 0, 7),
      );
      hit = outside;
      expect(getCalendarFocalDate(root, { x: 10, y: 10 }, new Date(2027, 0, 1))).toEqual(
        new Date(2027, 0, 1),
      );
      expect(getPointerDistance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
    } finally {
      if (original) {
        Object.defineProperty(document, "elementFromPoint", original);
      } else {
        Reflect.deleteProperty(document, "elementFromPoint");
      }
    }
  });
});
