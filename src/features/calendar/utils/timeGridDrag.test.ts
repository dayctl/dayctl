// @vitest-environment jsdom
import { expect, it, vi } from "vitest";

import { getAutoScrollDistance, getDropCell } from "./timeGridDrag";

function scroll(frame: number, duration: number) {
  let remainder = 0;
  let total = 0;

  for (let elapsed = 0; elapsed < duration; elapsed += frame) {
    const next = getAutoScrollDistance(10, frame, remainder);
    remainder = next.remainder;
    total += next.distance;
  }

  return total;
}

it("scrolls the same distance at 60 and 120 frames a second", () => {
  expect(Math.abs(scroll(1000 / 60, 1000) - scroll(1000 / 120, 1000))).toBeLessThanOrEqual(10);
});

it("limits the jump after a delayed frame", () => {
  const { distance, remainder } = getAutoScrollDistance(10, 2000, 0);

  expect(distance + remainder).toBeCloseTo(30);
});

it("finds the day behind an overlay scrollbar", () => {
  const root = document.createElement("div");
  root.innerHTML =
    '<div class="time-grid__scroll"><div data-pager-current><div data-gesture="slot" data-date="2026-12-27"></div></div></div>';
  const cell = root.querySelector<HTMLElement>("[data-gesture]")!;
  vi.stubGlobal("document", {
    elementFromPoint: (x: number) => (x > 985 ? root.querySelector(".time-grid__scroll") : cell),
  });

  expect(getDropCell(root, { x: 995, y: 100 })).toBe(cell);
  vi.unstubAllGlobals();
});
