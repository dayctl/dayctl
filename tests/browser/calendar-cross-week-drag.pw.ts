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

async function trackRelease(page: Page) {
  await page.evaluate(() => {
    const { dataset } = document.body;
    const scrollbarWidth = 16;
    const dateAt = (x: number, y: number) =>
      [x, x - scrollbarWidth]
        .flatMap((left) => document.elementsFromPoint(left, y))
        .map((element) => element.closest<HTMLElement>('[data-gesture="slot"]')?.dataset.date)
        .find(Boolean) ?? "";

    Object.assign(window, { dateAt });
    window.addEventListener(
      "pointerup",
      ({ clientX, clientY }) => {
        dataset.releasedOn = dateAt(clientX, clientY);
      },
      { capture: true },
    );
    new MutationObserver((records) => {
      for (const node of records.flatMap(({ removedNodes }) => [...removedNodes]))
        if (node instanceof Element && node.matches(".calendar-drag-overlay__destination"))
          dataset.lastLabel = node.textContent ?? "";
    }).observe(document.body, { childList: true, subtree: true });
  });
}

const dateAt = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([left, top]) =>
      (window as unknown as { dateAt: (x: number, y: number) => string }).dateAt(left, top),
    [x, y],
  );

const reaches = (page: Page, x: number, y: number, date: string) =>
  expect.poll(async () => (await dateAt(page, x, y)) >= date, FAST).toBe(true);

const returnsTo = (page: Page, x: number, y: number, date: string) =>
  expect
    .poll(async () => {
      const shown = await dateAt(page, x, y);
      return shown !== "" && shown <= date;
    }, FAST)
    .toBe(true);

async function release(page: Page) {
  await page.mouse.up();
  const { releasedOn = "", lastLabel = "" } = await page.evaluate(() => ({
    ...document.body.dataset,
  }));
  expect(releasedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  return { day: releasedOn, label: lastLabel };
}

const dayLabel = (day: string) => day.split("-").reverse().join(".");

async function openWeek(page: Page) {
  await openOverlapCalendar(page, SATURDAY, { vimEnabled: false, realTimeProfiling: true });
  await trackRelease(page);
}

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
