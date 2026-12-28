import type { Locator, Page } from "@playwright/test";

import type { FixtureEvent } from "./overlapEvents";

export const EVENTS: FixtureEvent[] = [
  { id: "past", title: "Past", day: "2026-01-05", start: "06:00", end: "07:30" },
  { id: "main", title: "Planning", day: "2026-01-06", start: "10:00", end: "12:00" },
  { id: "short", title: "Standup", day: "2026-01-07", start: "10:00", end: "10:15" },
];

export async function lift(page: Page, event: Locator, edge: "body" | "end" = "body") {
  await event.scrollIntoViewIfNeeded();
  const box = (await event.boundingBox())!;
  const grab = {
    x: box.x + box.width / 2,
    y: edge === "end" ? box.y + box.height - 2 : box.y + Math.min(24, box.height / 2),
  };
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  return { box, grab };
}
