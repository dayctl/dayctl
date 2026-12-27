import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { eventBlock, openOverlapCalendar } from "./overlapFixture";

const FAST = { intervals: [40] };
const SATURDAY = [
  { id: "sat", title: "Brunch", day: "2026-01-10", start: "10:00", end: "11:30" },
  { id: "mon", title: "Planning", day: "2026-01-12", start: "10:00", end: "11:00" },
];

const stored = (page: Page, id: string) =>
  page.evaluate((eventId) => {
    const store = (
      window as unknown as {
        eventStore: { event: { id: string; startsAt: string; endsAt: string } }[];
      }
    ).eventStore;
    const { startsAt, endsAt } = store.find((item) => item.event.id === eventId)!.event;
    const start = new Date(startsAt);

    return {
      day: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-${String(start.getDate()).padStart(2, "0")}`,
      time: `${String(start.getHours()).padStart(2, "0")}:${String(start.getMinutes()).padStart(2, "0")}`,
      minutes: (Date.parse(endsAt) - Date.parse(startsAt)) / 60000,
    };
  }, id);

async function lift(page: Page, id: string) {
  const box = (await eventBlock(page, id).boundingBox())!;
  const grab = { x: box.x + box.width / 2, y: box.y + 12 };
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await page.mouse.move(grab.x + 8, grab.y, { steps: 2 });
  return grab;
}

const right = async (page: Page) => {
  const box = (await page.locator(".calendar-gestures").boundingBox())!;
  return box.x + box.width;
};

const shownDestination = (page: Page) =>
  page.locator(".calendar-drag-overlay__destination").textContent();

const headerDate = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([left, top]) =>
      document
        .elementsFromPoint(left, top)
        .map((element) => element.closest<HTMLElement>('[data-gesture="slot"]')?.dataset.date)
        .find(Boolean),
    [x, y],
  );

test("dragging from Saturday to the edge reaches Monday of the next week", async ({ page }) => {
  await openOverlapCalendar(page, SATURDAY, { vimEnabled: false, realTimeProfiling: true });
  const grab = await lift(page, "sat");
  const edge = (await right(page)) - 12;
  await page.mouse.move(edge, grab.y, { steps: 6 });
  await expect.poll(() => shownDestination(page), FAST).toContain("Monday, 12.");
  await page.mouse.up();

  await expect
    .poll(() => stored(page, "sat"))
    .toEqual({ day: "2026-01-12", time: "10:00", minutes: 90 });
});

test("the lifted event stays under the pointer while weeks change", async ({ page }) => {
  await openOverlapCalendar(page, SATURDAY, { vimEnabled: false, realTimeProfiling: true });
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
  await openOverlapCalendar(page, SATURDAY, { vimEnabled: false, realTimeProfiling: true });
  const grab = await lift(page, "sat");
  const box = (await page.locator(".calendar-gestures").boundingBox())!;
  const edge = box.x + box.width - 12;
  await page.mouse.move(edge, grab.y, { steps: 4 });
  await expect.poll(() => headerDate(page, edge, grab.y), FAST).toBe("2026-01-12");
  await page.mouse.move(box.x + 8, grab.y, { steps: 4 });
  await expect.poll(() => headerDate(page, box.x + 100, grab.y), FAST).toBe("2026-01-05");
  await page.mouse.move(box.x + box.width / 2, grab.y, { steps: 4 });
  const date = await headerDate(page, box.x + box.width / 2, grab.y);
  await page.mouse.up();
  await expect.poll(() => stored(page, "sat")).toEqual({ day: date, time: "10:00", minutes: 90 });
});

for (const delay of [0, 60, 120, 180, 240, 320, 400]) {
  test(`a drop ${delay} ms after Monday appears lands on the day shown`, async ({ page }) => {
    await openOverlapCalendar(page, SATURDAY, { vimEnabled: false, realTimeProfiling: true });
    const grab = await lift(page, "sat");
    const edge = (await right(page)) - 12;
    await page.evaluate(() => {
      window.addEventListener(
        "pointerup",
        () => {
          document.body.dataset.shown =
            document.querySelector(".calendar-drag-overlay__destination")?.textContent ?? "";
        },
        { capture: true, once: true },
      );
    });
    await page.mouse.move(edge, grab.y, { steps: 6 });
    await expect.poll(() => shownDestination(page), FAST).toContain("Monday");
    await page.waitForTimeout(delay);
    await page.mouse.up();
    await expect(page.locator(".calendar-drag-overlay")).toHaveCount(0);

    const { day } = await stored(page, "sat");
    const weekday = new Date(`${day}T12:00:00`).toLocaleDateString("en-US", { weekday: "long" });
    expect(await page.locator("body").getAttribute("data-shown")).toContain(weekday);
  });
}

test("holding in the first day column reaches the previous week", async ({ page }) => {
  await openOverlapCalendar(page, SATURDAY, { vimEnabled: false, realTimeProfiling: true });
  const grab = await lift(page, "sat");
  const days = (await page.locator(".time-grid .calendar-pager").first().boundingBox())!;
  const edge = days.x + 10;
  await page.mouse.move(edge, grab.y, { steps: 6 });
  await expect.poll(() => shownDestination(page), FAST).toContain("Sunday, 04.");
  await page.mouse.up();
  await expect
    .poll(() => stored(page, "sat"))
    .toEqual({ day: "2026-01-04", time: "10:00", minutes: 90 });
});

test("an event dropped on the small calendar keeps its time and length", async ({ page }) => {
  await openOverlapCalendar(page, SATURDAY, { vimEnabled: false, realTimeProfiling: true });
  await lift(page, "sat");
  const day = page.locator('[data-drop-date="2026-02-05"]');
  const box = (await day.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 });
  await expect(day).toHaveAttribute("data-drop-target", "true");
  await page.waitForTimeout(900);
  await expect(day).toHaveAttribute("data-drop-target", "true");
  await page.mouse.up();
  await expect
    .poll(() => stored(page, "sat"))
    .toEqual({ day: "2026-02-05", time: "10:00", minutes: 90 });
  await expect(
    page.locator("[data-drop-target], [data-drag-source], .calendar-drag-overlay"),
  ).toHaveCount(0);
});

test("a resize crosses the week", async ({ page }) => {
  await openOverlapCalendar(page, SATURDAY, { vimEnabled: false, realTimeProfiling: true });
  const box = (await eventBlock(page, "sat").boundingBox())!;
  const edge = (await right(page)) - 12;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 2);
  await page.mouse.down();
  await page.mouse.move(edge, box.y + box.height - 2, { steps: 6 });
  await expect.poll(() => headerDate(page, edge, box.y), FAST).toBe("2026-01-12");
  await page.mouse.up();
  await expect
    .poll(() => stored(page, "sat"))
    .toEqual({ day: "2026-01-10", time: "10:00", minutes: 2 * 1440 + 90 });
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
