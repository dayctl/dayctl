// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import {
  applyTimeGridZoom,
  getTimeGridMinimumZoom,
  getTimeGridVerticalGeometryKey,
} from "./timeGridZoom";
import type { TimeGridZoomTarget } from "./timeGridZoom";

function makeTarget(hourCount = 10): TimeGridZoomTarget {
  const grid = document.createElement("div");
  const scroll = document.createElement("div");
  const body = document.createElement("div");
  const day = document.createElement("div");
  day.className = "time-grid__day";
  const header = document.createElement("div");
  grid.style.setProperty("--time-grid-zoom", "1");
  for (let hour = 0; hour < hourCount; hour += 1) {
    day.append(document.createElement("div"));
    day.lastElementChild!.className = "time-grid__slot";
  }
  body.append(day);
  Object.defineProperty(scroll, "clientHeight", { value: 500 });
  Object.defineProperty(header, "offsetHeight", { value: 100 });
  scroll.append(body, header);
  const target = { grid, scroll, body, header };
  setRect(scroll, new DOMRect(0, 100, 800, 500));
  setRect(header, new DOMRect(0, 100, 800, 60));
  setRect(body, new DOMRect(0, 200, 800, hourCount * 64));
  return target;
}

function setRect(element: HTMLElement, rect: DOMRect) {
  element.getBoundingClientRect = () => rect;
}

describe("time grid zoom geometry", () => {
  it("calculates a viewport minimum from visible hour rows and available height", () => {
    expect(getTimeGridMinimumZoom(makeTarget(10))).toBeCloseTo(400 / 640);
    expect(getTimeGridMinimumZoom(makeTarget(2))).toBe(2.5);
  });

  it("preserves the time under the pointer with one geometry read", () => {
    const target = makeTarget(24);
    target.scroll.scrollTop = 300;

    expect(applyTimeGridZoom(target, 2, 250)).toBe(2);
    expect(target.scroll.scrollTop).toBe(350);
    expect(target.grid.style.getPropertyValue("--time-grid-zoom")).toBe("2");
    expect(target.scroll.style.getPropertyValue("overflow-anchor")).toBe("none");
  });
});

describe("time grid vertical geometry key", () => {
  it("tracks scroll, header and body height but not zoom or scroll position", () => {
    const target = makeTarget(10);
    const key = getTimeGridVerticalGeometryKey(target);

    expect(key).toBe("500|100|0");

    target.grid.style.setProperty("--time-grid-zoom", "2");
    target.scroll.scrollTop = 40;
    expect(getTimeGridVerticalGeometryKey(target)).toBe(key);

    const body = makeTarget(10);
    Object.defineProperty(body.body, "offsetHeight", { value: 900 });
    expect(getTimeGridVerticalGeometryKey(body)).not.toBe(key);
  });
});
