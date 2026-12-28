import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { eventBlock, openOverlapCalendar } from "./overlapFixture";
import {
  ids,
  desktop,
  box,
  exposedPoint,
  hitTarget,
  selected,
  frontEvent,
  hover,
} from "./calendarOverlapFixture";

const times = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("[data-pager-current] button[data-event-id]")]
      .map((element) => `${element.dataset.eventId} ${element.getAttribute("aria-label")}`)
      .sort(),
  );

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
}

test("background resize handles do not intercept foreground events", async ({ page }) => {
  await page.setViewportSize(desktop);
  await openOverlapCalendar(page);

  const covered = await box(eventBlock(page, "partial-a"));
  const front = await box(eventBlock(page, "partial-b"));
  const underFront = { x: front.x + 10, y: covered.y + covered.height };

  expect(await hitTarget(page, underFront)).toBe("event:partial-b");

  const handle = { x: covered.x + 5, y: covered.y + covered.height };
  expect(await hitTarget(page, handle)).toBe("resize:partial-a");

  const hour = covered.height / 2;
  const before = await times(page);
  await drag(page, handle, { x: handle.x, y: handle.y + hour });

  await expect(eventBlock(page, "partial-a")).toHaveAttribute("aria-label", /09:00 to 12:00/);
  const after = await times(page);
  expect(after.filter((label) => !before.includes(label))).toHaveLength(1);
});

test("moving an event into a dense group changes only that event", async ({ page }) => {
  await page.setViewportSize(desktop);
  await openOverlapCalendar(page);

  const source = await box(eventBlock(page, "alone"));
  const target = await box(eventBlock(page, "same-2"));
  const before = await times(page);
  const grab = { x: source.x + 40, y: source.y + 10 };

  await drag(page, grab, { x: target.x + 3, y: target.y + 10 });

  await expect(eventBlock(page, "alone")).toHaveAttribute("data-date", "2026-01-06");
  await expect(eventBlock(page, "alone")).toHaveAttribute("aria-label", /09:00 to 10:00/);
  const after = await times(page);
  expect(after.filter((label) => !before.includes(label))).toHaveLength(1);
  expect((await selected(page)).filter((id) => id !== "alone")).toEqual([]);
});

test("an event covered by the selection can be dragged without moving another", async ({
  page,
}) => {
  await page.setViewportSize(desktop);
  await openOverlapCalendar(page);

  const interview = await exposedPoint(page, "same-1");
  await page.mouse.click(interview.x, interview.y);
  await page.keyboard.press("Escape");
  const before = await times(page);
  const budget = await exposedPoint(page, "same-2");
  const hourHeight = (await box(eventBlock(page, "alone"))).height;

  await drag(page, budget, { x: budget.x, y: budget.y + hourHeight * 2 });

  await expect(eventBlock(page, "same-2")).toHaveAttribute("aria-label", /11:00 to 12:30/);
  const after = await times(page);
  expect(after.filter((label) => !before.includes(label))).toHaveLength(1);
});

test("keyboard hints and focus reach every event while another is raised", async ({ page }) => {
  await page.setViewportSize(desktop);
  await openOverlapCalendar(page);

  const interview = await exposedPoint(page, "same-1");
  await page.mouse.click(interview.x, interview.y);
  await page.keyboard.press("Escape");
  await page.keyboard.press("f");

  const hints = page.locator("[data-pager-current] [data-event-hint]");
  await expect(hints).toHaveCount(ids.length);

  for (const hint of await hints.all()) {
    const bounds = await box(hint);
    const owner = await hint.evaluate((element) =>
      element.closest<HTMLElement>("[data-event-id]")!.getAttribute("data-event-id"),
    );
    const point = { x: bounds.x + 3, y: bounds.y + bounds.height / 2 };
    expect(await hitTarget(page, point)).toBe(`event:${owner}`);
  }

  await page.keyboard.press("Escape");
  await hover(page, "same-3");
  await page.keyboard.press("Shift");
  await eventBlock(page, "same-0").focus();
  expect(
    await eventBlock(page, "same-0").evaluate((element) => element.matches(":focus-visible")),
  ).toBe(true);
  await expect.poll(() => frontEvent(page, "same-0")).toBe("event:same-0");
});

test("resizing a raised event changes only that event and keeps it in front", async ({ page }) => {
  await page.setViewportSize(desktop);
  await openOverlapCalendar(page);

  await hover(page, "same-2");
  const bounds = await box(eventBlock(page, "same-2"));
  const handle = { x: bounds.x + bounds.width - 5, y: bounds.y + bounds.height };
  const before = await times(page);
  const hourHeight = (await box(eventBlock(page, "alone"))).height;

  await page.mouse.move(handle.x, handle.y);
  expect(await hitTarget(page, handle)).toBe("resize:same-2");
  await drag(page, handle, { x: handle.x, y: handle.y + hourHeight });

  await expect(eventBlock(page, "same-2")).toHaveAttribute("aria-label", /09:00 to 11:30/);
  const after = await times(page);
  expect(after.filter((label) => !before.includes(label))).toHaveLength(1);
});
