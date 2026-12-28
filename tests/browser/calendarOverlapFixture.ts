import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { eventBlock } from "./overlapFixture";
import { OVERLAP_WEEK } from "./overlapEvents";

export const ids = OVERLAP_WEEK.map((item) => item.id);
export const desktop = { width: 1280, height: 850 };
export const narrow = { width: 390, height: 844 };

export async function box(locator: Locator) {
  const bounds = await locator.boundingBox();
  expect(bounds).not.toBeNull();
  return bounds!;
}

export async function exposedPoint(page: Page, id: string, y = 30) {
  const bounds = await box(eventBlock(page, id));
  return { x: bounds.x + 3, y: bounds.y + y };
}

export function hitTarget(page: Page, point: { x: number; y: number }) {
  return page.evaluate(({ x, y }) => {
    const hit = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-event-id]");
    return hit ? `${hit.dataset.gesture}:${hit.dataset.eventId}` : null;
  }, point);
}

export const selected = (page: Page) =>
  page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        '[data-pager-current] button[data-gesture="event"][data-selected="true"]',
      ),
    ].map((element) => element.dataset.eventId),
  );

export const dense = ["same-0", "same-1", "same-2", "same-3", "same-4"];

export async function frontEvent(page: Page, id: string) {
  const bounds = await box(eventBlock(page, id));
  return hitTarget(page, { x: bounds.x + bounds.width - 3, y: bounds.y + 30 });
}

export async function hover(page: Page, id: string) {
  await (await eventBlock(page, id).elementHandle()).waitForElementState("stable");
  const point = await exposedPoint(page, id);
  await page.mouse.move(point.x, point.y);
}
