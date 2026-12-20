import { expect, it } from "vitest";

import { exceedsDragThreshold } from "./dragThreshold";
import { autoscrollStep, sortableShifts, sortableTarget } from "./sortableGeometry";

const slots = [
  { top: 0, height: 200 },
  { top: 212, height: 400 },
  { top: 624, height: 100 },
];

it("starts a drag only past the pointer threshold", () => {
  expect(exceedsDragThreshold(4, 0, "mouse")).toBe(false);
  expect(exceedsDragThreshold(5, 0, "mouse")).toBe(true);
  expect(exceedsDragThreshold(9, 0, "touch")).toBe(false);
  expect(exceedsDragThreshold(0, 10, "touch")).toBe(true);
});

it("moves the target only after the pointer passes a neighbor's middle", () => {
  expect(sortableTarget(slots, 0, 411)).toBe(0);
  expect(sortableTarget(slots, 0, 413)).toBe(1);
  expect(sortableTarget(slots, 0, 900)).toBe(2);
  expect(sortableTarget(slots, 2, 413)).toBe(2);
  expect(sortableTarget(slots, 2, 99)).toBe(0);
});

it("displaces variable-height neighbors by the dragged height and gap", () => {
  expect(sortableShifts(slots, 0, 2)).toEqual({ items: [0, -212, -212], source: 524 });
  expect(sortableShifts(slots, 2, 0)).toEqual({ items: [112, 112, 0], source: -624 });
  expect(sortableShifts(slots, 1, 1)).toEqual({ items: [0, 0, 0], source: 0 });
});

it("autoscrolls faster the closer the pointer is to an edge", () => {
  expect(autoscrollStep(200, 0, 400)).toBe(0);
  expect(autoscrollStep(30, 0, 400)).toBeLessThan(0);
  expect(autoscrollStep(399, 0, 400)).toBeGreaterThan(autoscrollStep(370, 0, 400));
  expect(autoscrollStep(999, 0, 400)).toBe(12);
});
