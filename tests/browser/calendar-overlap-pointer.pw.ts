import { expect, test } from "@playwright/test";

import { openOverlapCalendar } from "./overlapFixture";
import {
  desktop,
  exposedPoint,
  selected,
  dense,
  frontEvent,
  hover,
} from "./calendarOverlapFixture";

test("a resting or sweeping pointer never makes the stacking oscillate", async ({ page }) => {
  await page.setViewportSize(desktop);
  await openOverlapCalendar(page);
  await page.evaluate(() => {
    const changes: string[] = [];
    new MutationObserver((records) => {
      for (const record of records) {
        const layer = record.target as HTMLElement;
        if (layer.dataset.hovered) {
          changes.push(layer.querySelector<HTMLElement>("[data-event-id]")!.dataset.eventId!);
        }
      }
    }).observe(document.body, { subtree: true, attributeFilter: ["data-hovered"] });
    Object.assign(window, { changes });
  });
  const changes = () => page.evaluate(() => (window as unknown as { changes: string[] }).changes);

  const first = await exposedPoint(page, "same-0");
  const last = await exposedPoint(page, "same-4");
  await page.mouse.move(first.x, first.y);
  await page.mouse.move(last.x, last.y, { steps: 40 });
  expect(await changes()).toEqual(dense);

  for (let index = 0; index < 5; index += 1) {
    await page.mouse.move(last.x + (index % 2), last.y);
  }
  expect(await changes()).toEqual(dense);
});

test("leaving the group restores the selection, which never blocks its neighbours", async ({
  page,
}) => {
  await page.setViewportSize(desktop);
  await openOverlapCalendar(page);

  const interview = await exposedPoint(page, "same-1");
  await page.mouse.click(interview.x, interview.y);
  await page.keyboard.press("Escape");
  expect(await selected(page)).toEqual(["same-1"]);

  await hover(page, "same-2");
  expect(await frontEvent(page, "same-2")).toBe("event:same-2");
  expect(await selected(page)).toEqual(["same-1"]);

  await page.mouse.move(5, 5);
  await expect.poll(() => frontEvent(page, "same-1")).toBe("event:same-1");
  await expect(page.locator("[data-hovered]")).toHaveCount(0);

  const budget = await exposedPoint(page, "same-2");
  await page.mouse.dblclick(budget.x, budget.y);
  await expect(page.getByRole("dialog").getByLabel("Event title")).toHaveValue("Budget");
});
