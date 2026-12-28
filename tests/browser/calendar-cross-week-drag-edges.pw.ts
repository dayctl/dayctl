import { expect, test } from "@playwright/test";

import {
  stored,
  lift,
  right,
  reaches,
  returnsTo,
  release,
  dayLabel,
  openWeek,
} from "./calendarCrossWeekDragFixture";

test(
  "dragging from Saturday to the edge reaches Monday of the next week",
  { tag: "@smoke" },
  async ({ page }) => {
    await openWeek(page);
    const grab = await lift(page, "sat");
    const edge = (await right(page)) - 12;
    await page.mouse.move(edge, grab.y, { steps: 6 });
    await reaches(page, edge, grab.y, "2026-01-12");
    const { day, label } = await release(page);

    expect(day >= "2026-01-12").toBe(true);
    expect(label).toContain(dayLabel(day));
    await expect.poll(() => stored(page, "sat")).toEqual({ day, time: "10:00", minutes: 90 });
  },
);

test("the lifted event stays under the pointer while weeks change", async ({ page }) => {
  await openWeek(page);
  const grab = await lift(page, "sat");
  const edge = (await right(page)) - 12;
  await page.mouse.move(edge, grab.y, { steps: 4 });

  const gaps: number[] = [];
  for (let step = 0; step < 40; step += 1) {
    const x = edge - (step % 2) * 20;
    await page.mouse.move(x, grab.y);
    const box = (await page.locator(".calendar-drag-overlay").boundingBox())!;
    gaps.push(Math.abs(box.x + box.width / 2 - x));
    await page.waitForTimeout(20);
  }
  expect(Math.max(...gaps)).toBeLessThan(12);
  await expect(page.locator(".calendar-drag-overlay__destination")).toContainText("2026");
  await page.keyboard.press("Escape");
  await expect(page.locator(".calendar-drag-overlay")).toHaveCount(0);
  await page.mouse.up();
  expect(await stored(page, "sat")).toEqual({ day: "2026-01-10", time: "10:00", minutes: 90 });
});

test("reversing at the opposite edge returns to the first week", async ({ page }) => {
  await openWeek(page);
  const grab = await lift(page, "sat");
  const box = (await page.locator(".calendar-gestures").boundingBox())!;
  const edge = box.x + box.width - 12;
  await page.mouse.move(edge, grab.y, { steps: 4 });
  await reaches(page, edge, grab.y, "2026-01-12");
  await page.mouse.move(box.x + 8, grab.y, { steps: 4 });
  await returnsTo(page, box.x + 100, grab.y, "2026-01-05");
  await page.mouse.move(box.x + box.width / 2, grab.y, { steps: 4 });
  const { day } = await release(page);
  await expect.poll(() => stored(page, "sat")).toEqual({ day, time: "10:00", minutes: 90 });
});

for (const delay of [0, 120, 320]) {
  test(`a drop ${delay} ms after Monday appears lands on the day shown`, async ({ page }) => {
    await openWeek(page);
    const grab = await lift(page, "sat");
    const edge = (await right(page)) - 12;
    await page.mouse.move(edge, grab.y, { steps: 6 });
    await reaches(page, edge, grab.y, "2026-01-12");
    await page.waitForTimeout(delay);
    const { day, label } = await release(page);

    expect(label).toContain(dayLabel(day));
    await expect.poll(() => stored(page, "sat")).toEqual({ day, time: "10:00", minutes: 90 });
    await expect(page.locator(".calendar-drag-overlay")).toHaveCount(0);
  });
}
