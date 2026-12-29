import { expect, it } from "vitest";

import { parseEstimate } from "./taskEstimate";

it.each([
  ["45", 45],
  ["45m", 45],
  ["1h", 60],
  ["1h 30m", 90],
  ["2 hours 5 minutes", 125],
  ["1h30", 90],
  ["24h", 1440],
])("reads %s", (text, minutes) => expect(parseEstimate(text)).toBe(minutes));

it.each(["", "soon", "4", "25h", "-10", "1.5h"])("refuses %s", (text) =>
  expect(parseEstimate(text)).toBeNull(),
);
