// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { getManipulation } from "./calendarGestureTarget";

describe("getManipulation", () => {
  it("uses pointer day inside a spanning continuation segment as drag origin", () => {
    const target = document.createElement("button");
    target.dataset.gesture = "event";
    target.dataset.draggable = "true";
    target.dataset.eventId = "event-1";
    target.dataset.date = "2026-12-08";
    target.dataset.rangeStart = "2026-12-08";
    target.dataset.rangeEnd = "2026-12-11";
    target.getBoundingClientRect = () => ({ left: 100, right: 500, width: 400 }) as DOMRect;

    expect(getManipulation(target, { x: 450, y: 40 })?.sourceDate).toBe("2026-12-11");
  });
});
