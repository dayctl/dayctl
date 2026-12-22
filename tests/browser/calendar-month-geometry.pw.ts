import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { openOverlapCalendar } from "./overlapFixture";

async function nextPeriod(page: Page, times = 1) {
  const next = page.getByRole("button", { name: "Next period" });
  for (let index = 0; index < times; index += 1) {
    await next.click();
  }
}

test("renders an explicit row per week for a five-week month", async ({ page }) => {
  await openOverlapCalendar(page, [], { view: "month" });
  await nextPeriod(page);

  const grid = page.locator("[data-pager-current] .month-view__grid");
  await expect(grid).toHaveAttribute("data-weeks", "5");

  const rows = page.locator("[data-pager-current] .month-view__week");
  await expect(rows).toHaveCount(5);

  const rowBoxes = await rows.evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom, height: rect.height };
    }),
  );
  const gridBox = await grid.boundingBox();

  expect(gridBox).not.toBeNull();
  for (const box of rowBoxes) {
    expect(box.height).toBeGreaterThan(0);
  }
  for (let index = 1; index < rowBoxes.length; index += 1) {
    expect(rowBoxes[index].top).toBeCloseTo(rowBoxes[index - 1].bottom, 0);
  }
  expect(rowBoxes[rowBoxes.length - 1].bottom).toBeLessThanOrEqual(
    gridBox!.y + gridBox!.height + 1,
  );
});

test("renders an explicit row per week for a six-week month", async ({ page }) => {
  await openOverlapCalendar(page, [], { view: "month" });
  await nextPeriod(page, 2);

  const grid = page.locator("[data-pager-current] .month-view__grid");
  await expect(grid).toHaveAttribute("data-weeks", "6");

  const rows = page.locator("[data-pager-current] .month-view__week");
  await expect(rows).toHaveCount(6);

  const rowBoxes = await rows.evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom, height: rect.height };
    }),
  );
  for (let index = 1; index < rowBoxes.length; index += 1) {
    expect(rowBoxes[index].top).toBeCloseTo(rowBoxes[index - 1].bottom, 0);
  }
});

test("recomputes visible event capacity when the window is resized, without clipping events or the overflow control", async ({
  page,
}) => {
  const day = "2026-01-07";
  const events = Array.from({ length: 8 }, (_, index) => ({
    id: `dense-${index}`,
    title: `Dense ${index}`,
    day,
    start: `${String(8 + index).padStart(2, "0")}:00`,
    end: `${String(8 + index).padStart(2, "0")}:30`,
  }));

  await page.setViewportSize({ width: 1280, height: 700 });
  await openOverlapCalendar(page, events, { view: "month" });

  const cell = page.locator(`[data-pager-current] [data-gesture="day"][data-date="${day}"]`);
  const week = page.locator(`[data-pager-current] .month-view__week:has([data-date="${day}"])`);

  const more = cell.getByRole("button", { name: /more events/ });
  await expect(more).toBeVisible();
  const shortCount = Number((await more.getAttribute("aria-label"))?.match(/^(\d+)/)?.[1]);
  expect(shortCount).toBeGreaterThan(0);

  const moreBox = await more.boundingBox();
  const cellBox = await cell.boundingBox();
  expect(moreBox).not.toBeNull();
  expect(cellBox).not.toBeNull();
  expect(moreBox!.y + moreBox!.height).toBeLessThanOrEqual(cellBox!.y + cellBox!.height + 1);

  for (const block of await page
    .locator(`[data-pager-current] .month-view__event-layer .month-view__event`)
    .all()) {
    const eventBox = await block.boundingBox();
    const weekBox = await week.boundingBox();
    expect(eventBox).not.toBeNull();
    expect(weekBox).not.toBeNull();
    expect(eventBox!.y).toBeGreaterThanOrEqual(weekBox!.y - 1);
    expect(eventBox!.y + eventBox!.height).toBeLessThanOrEqual(weekBox!.y + weekBox!.height + 1);
  }

  await page.setViewportSize({ width: 1280, height: 1400 });

  await expect
    .poll(async () => {
      if ((await more.count()) === 0) return 0;
      const label = await more.getAttribute("aria-label");
      return Number(label?.match(/^(\d+)/)?.[1] ?? 0);
    })
    .toBeLessThan(shortCount);

  for (const block of await page
    .locator(`[data-pager-current] .month-view__event-layer .month-view__event`)
    .all()) {
    const eventBox = await block.boundingBox();
    const weekBox = await week.boundingBox();
    expect(eventBox).not.toBeNull();
    expect(weekBox).not.toBeNull();
    expect(eventBox!.y + eventBox!.height).toBeLessThanOrEqual(weekBox!.y + weekBox!.height + 1);
  }
});
