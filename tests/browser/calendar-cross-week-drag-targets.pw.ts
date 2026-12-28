import { expect, test } from "@playwright/test";

import { eventBlock, openOverlapCalendar } from "./overlapFixture";
import {
  SATURDAY,
  stored,
  lift,
  right,
  reaches,
  returnsTo,
  release,
  dayLabel,
  openWeek,
} from "./calendarCrossWeekDragFixture";

test("holding in the first day column reaches the previous week", async ({ page }) => {
  await openWeek(page);
  const grab = await lift(page, "sat");
  const days = (await page.locator(".time-grid .calendar-pager").first().boundingBox())!;
  const edge = days.x + 10;
  await page.mouse.move(edge, grab.y, { steps: 6 });
  await returnsTo(page, edge, grab.y, "2026-01-04");
  const { day, label } = await release(page);

  expect(day <= "2026-01-04").toBe(true);
  expect(label).toContain(dayLabel(day));
  await expect.poll(() => stored(page, "sat")).toEqual({ day, time: "10:00", minutes: 90 });
});

test("an event dropped on the small calendar keeps its time and length", async ({ page }) => {
  await openOverlapCalendar(page, SATURDAY, { vimEnabled: false });
  await lift(page, "sat");
  const day = page.locator('[data-drop-date="2026-02-05"]');
  const box = (await day.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 });
  await expect(day).toHaveAttribute("data-drop-target", "true");
  await page.clock.runFor(900);
  await expect(day).toHaveAttribute("data-drop-target", "true");
  await page.mouse.up();
  await expect
    .poll(() => stored(page, "sat"))
    .toEqual({ day: "2026-02-05", time: "10:00", minutes: 90 });
  await expect(
    page.locator("[data-drop-target], [data-drag-source], .calendar-drag-overlay"),
  ).toHaveCount(0);
});

test("a resize crosses the week", { tag: "@smoke" }, async ({ page }) => {
  await openWeek(page);
  const box = (await eventBlock(page, "sat").boundingBox())!;
  const edge = (await right(page)) - 12;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 2);
  await page.mouse.down();
  await page.mouse.move(edge, box.y + box.height - 2, { steps: 6 });
  await reaches(page, edge, box.y, "2026-01-12");
  const incoming = page.locator('[data-gesture="slot"][data-date="2026-01-12"]');
  await expect(incoming.locator(".time-grid__drag-preview")).toHaveCount(1);
  const { day } = await release(page);
  const days = (Date.parse(day) - Date.parse("2026-01-10")) / 86_400_000;
  expect(days).toBeGreaterThanOrEqual(2);
  await expect
    .poll(() => stored(page, "sat"))
    .toEqual({ day: "2026-01-10", time: "10:00", minutes: days * 1440 + 90 });
});

test("a month drag crosses into the next month", async ({ page }) => {
  await openOverlapCalendar(page, SATURDAY, {
    view: "month",
    vimEnabled: false,
    realTimeProfiling: true,
  });
  const grab = await lift(page, "sat");
  const edge = (await right(page)) - 12;
  await page.mouse.move(edge, grab.y, { steps: 6 });
  await expect(page.locator('[data-pager-current][data-pager-date="2026-02-01"]')).toBeVisible();
  const target = page.locator('[data-pager-current] [data-gesture="day"][data-date="2026-02-11"]');
  const cell = (await target.boundingBox())!;
  await page.mouse.move(cell.x + cell.width / 2, cell.y + cell.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(() => stored(page, "sat"))
    .toEqual({ day: "2026-02-11", time: "10:00", minutes: 90 });
});
