import { expect, test } from "@playwright/test";

import { eventBlock, openOverlapCalendar } from "./overlapFixture";
import type { FixtureEvent } from "./overlapFixture";

const DURATIONS = [5, 10, 15, 20, 30, 60];

const at = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

const EVENTS: FixtureEvent[] = [
  ...DURATIONS.map((duration, index) => ({
    id: `short-${duration}`,
    title: `Standup ${duration} min`,
    day: "2026-01-05",
    start: at(9 * 60 + index * 60),
    end: at(9 * 60 + index * 60 + duration),
    repeats: duration === 15,
  })),
  {
    id: "long-title",
    title: "A very long title that has to truncate horizontally instead of wrapping",
    day: "2026-01-06",
    start: "09:00",
    end: "09:15",
  },
  { id: "adjacent-a", title: "Adjacent one", day: "2026-01-06", start: "10:00", end: "10:15" },
  { id: "adjacent-b", title: "Adjacent two", day: "2026-01-06", start: "10:15", end: "10:30" },
  { id: "overlap-a", title: "Overlap one", day: "2026-01-06", start: "11:00", end: "11:15" },
  { id: "overlap-b", title: "Overlap two", day: "2026-01-06", start: "11:05", end: "11:20" },
];

test("short events keep a readable title", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openOverlapCalendar(page, EVENTS, { view: "week" });

  const fifteen = eventBlock(page, "short-15");
  const title = fifteen.locator(".time-grid__event-title");
  await expect(title).toBeVisible();
  expect(await title.evaluate((element) => element.scrollHeight <= element.clientHeight + 1)).toBe(
    true,
  );
  const box = (await fifteen.boundingBox())!;
  const titleBox = (await title.boundingBox())!;
  expect(titleBox.height).toBeLessThanOrEqual(box.height);
  await expect(fifteen).toHaveAttribute("title", "Standup 15 min");

  for (const id of ["short-20", "short-30", "short-60", "long-title", "adjacent-a", "adjacent-b"]) {
    await expect(eventBlock(page, id).locator(".time-grid__event-title")).toBeVisible();
  }

  const first = (await eventBlock(page, "adjacent-a").boundingBox())!;
  const second = (await eventBlock(page, "adjacent-b").boundingBox())!;
  expect(Math.abs(first.y + first.height - second.y)).toBeLessThan(1.5);

  await fifteen.click();
  await expect(fifteen).toHaveAttribute("data-selected", "true");
});
