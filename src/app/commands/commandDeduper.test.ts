import { expect, it } from "vitest";

import { DUPLICATE_WINDOW_MS, createCommandDeduper } from "./commandDeduper";

it("drops the same command repeated inside the duplicate window", () => {
  let time = 1000;
  const accept = createCommandDeduper(() => time);

  expect(accept("settings.open")).toBe(true);
  time += DUPLICATE_WINDOW_MS - 1;
  expect(accept("settings.open")).toBe(false);
  expect(accept("help.open")).toBe(true);
  time += DUPLICATE_WINDOW_MS;
  expect(accept("settings.open")).toBe(true);
});

it("does not suppress reopening search inside the duplicate window", () => {
  const accept = createCommandDeduper(() => 1000);

  expect(accept("search.open")).toBe(true);
  expect(accept("search.open")).toBe(true);
});

it("accepts a command again after another command ran in between", () => {
  const accept = createCommandDeduper(() => 1000);

  expect(accept("calendar.open")).toBe(true);
  expect(accept("tasks.open")).toBe(true);
  expect(accept("calendar.open")).toBe(true);
});
