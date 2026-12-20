import { expect, it } from "vitest";

import { getMonthLaneCapacity } from "./monthWeekLayout";

it.each([
  [120, 3],
  [240, 8],
  [40, 1],
])("fits %i px rows with %i event lanes", (height, lanes) => {
  expect(getMonthLaneCapacity(height, 36, 20, 4)).toBe(lanes);
});
