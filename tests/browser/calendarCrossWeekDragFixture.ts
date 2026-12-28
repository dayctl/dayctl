import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { eventBlock, openOverlapCalendar } from "./overlapFixture";

const FAST = { intervals: [40] };
export const SATURDAY = [
  { id: "sat", title: "Brunch", day: "2026-01-10", start: "10:00", end: "11:30" },
  { id: "mon", title: "Planning", day: "2026-01-12", start: "10:00", end: "11:00" },
];

export const stored = (page: Page, id: string) =>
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

export async function lift(page: Page, id: string) {
  const box = (await eventBlock(page, id).boundingBox())!;
  const grab = { x: box.x + box.width / 2, y: box.y + 12 };
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await page.mouse.move(grab.x + 8, grab.y, { steps: 2 });
  return grab;
}

export const right = async (page: Page) => {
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

export const dateAt = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([left, top]) =>
      (window as unknown as { dateAt: (x: number, y: number) => string }).dateAt(left, top),
    [x, y],
  );

export const reaches = (page: Page, x: number, y: number, date: string) =>
  expect.poll(async () => (await dateAt(page, x, y)) >= date, FAST).toBe(true);

export const returnsTo = (page: Page, x: number, y: number, date: string) =>
  expect
    .poll(async () => {
      const shown = await dateAt(page, x, y);
      return shown !== "" && shown <= date;
    }, FAST)
    .toBe(true);

export async function release(page: Page) {
  await page.mouse.up();
  const { releasedOn = "", lastLabel = "" } = await page.evaluate(() => ({
    ...document.body.dataset,
  }));
  expect(releasedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  return { day: releasedOn, label: lastLabel };
}

export const dayLabel = (day: string) => day.split("-").reverse().join(".");

export async function openWeek(page: Page) {
  await openOverlapCalendar(page, SATURDAY, { vimEnabled: false, realTimeProfiling: true });
  await trackRelease(page);
}
