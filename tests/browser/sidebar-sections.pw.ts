import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { openOverlapCalendar } from "./overlapFixture";
import { OVERLAP_WEEK } from "./overlapEvents";

const order = (page: Page) =>
  page
    .locator(".app-sidebar__body > [data-sortable-id]")
    .evaluateAll((items) => items.map((item) => item.getAttribute("data-sortable-id")));

const handle = (page: Page, name: RegExp) =>
  page.locator(".sidebar-section__toggle", { hasText: name });

const leftovers = (page: Page) =>
  page.locator(".ds-drag-overlay, .ds-sortable-placeholder, [data-sortable-source]");

async function drag(page: Page, from: RegExp, to: RegExp) {
  const source = (await handle(page, from).boundingBox())!;
  const target = (await page.locator(".sidebar-section", { has: handle(page, to) }).boundingBox())!;
  await page.mouse.move(source.x + 40, source.y + 10);
  await page.mouse.down();
  await page.mouse.move(source.x + 40, target.y + target.height - 4, { steps: 8 });
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openOverlapCalendar(page, OVERLAP_WEEK);
});

test("drags a section with a preview and placeholder and persists once", async ({ page }) => {
  await page.evaluate(() => {
    const original = localStorage.setItem.bind(localStorage);
    Object.assign(window, { writes: 0 });
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === "dayctl.preferences.v1") (window as unknown as { writes: number }).writes += 1;
      original(key, value);
    };
  });
  await drag(page, /Timeline/, /Calendars/);

  await expect(page.locator(".ds-sortable-overlay")).toBeVisible();
  await expect(page.locator(".ds-sortable-placeholder")).toBeVisible();
  expect(await page.locator(".ds-sortable-overlay [id]").count()).toBe(0);
  await page.mouse.up();

  await expect(leftovers(page)).toHaveCount(0);
  expect(await order(page)).toEqual(["miniCalendar", "calendars", "timeline", "tasks"]);
  await expect(handle(page, /Timeline/)).toHaveAttribute("aria-expanded", "true");
  expect(await page.evaluate(() => (window as unknown as { writes: number }).writes)).toBe(1);
});

test("Escape and window blur restore the order", async ({ page }) => {
  await drag(page, /Timeline/, /Calendars/);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(leftovers(page)).toHaveCount(0);

  await drag(page, /Timeline/, /Calendars/);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.mouse.up();
  await expect(leftovers(page)).toHaveCount(0);
  expect(await order(page)).toEqual(["miniCalendar", "timeline", "calendars", "tasks"]);
  await expect(handle(page, /Timeline/)).toHaveAttribute("aria-expanded", "true");
});

test("a short press still toggles and keyboard reordering announces", async ({ page }) => {
  await handle(page, /Calendars/).click();
  await expect(handle(page, /Calendars/)).toHaveAttribute("aria-expanded", "false");

  await handle(page, /Calendars/).press("Alt+ArrowUp");
  expect(await order(page)).toEqual(["miniCalendar", "calendars", "timeline", "tasks"]);
  await expect(handle(page, /Calendars/)).toBeFocused();
  await expect(page.getByText("Calendars moved to position 2 of 4")).toBeAttached();
});

test("motion off keeps the drag feedback and releases without leftovers", async ({ page }) => {
  await page.evaluate(() => (document.documentElement.dataset.motion = "off"));
  await drag(page, /Timeline/, /Calendars/);
  await expect(page.locator(".ds-sortable-placeholder")).toBeVisible();
  await page.mouse.up();

  await expect(leftovers(page)).toHaveCount(0);
  expect(await order(page)).toEqual(["miniCalendar", "calendars", "timeline", "tasks"]);
  await drag(page, /Calendars/, /Timeline/);
  await page.mouse.up();
  await expect(leftovers(page)).toHaveCount(0);
  expect(await order(page)).toEqual(["miniCalendar", "timeline", "calendars", "tasks"]);
});

test("leaving the sidebar mid-drag cleans up", async ({ page }) => {
  await drag(page, /Timeline/, /Calendars/);
  await page.keyboard.press("Control+,");
  await page.mouse.up();

  await expect(leftovers(page)).toHaveCount(0);
});

test("reordering keeps the timeline scroll position", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 620 });
  const scroller = page.locator('[data-sortable-id="timeline"] .sidebar-section__content');
  await scroller.evaluate((node) => (node.scrollTop = 60));
  await handle(page, /Timeline/).press("Alt+ArrowUp");

  expect(await order(page)).toEqual(["timeline", "miniCalendar", "calendars", "tasks"]);
  expect(await scroller.evaluate((node) => node.scrollTop)).toBe(60);
});

test("hides, shows and resets sections from the sidebar menu", async ({ page }) => {
  await handle(page, /Timeline/).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Hide section" }).click();
  expect(await order(page)).toEqual(["miniCalendar", "calendars", "tasks"]);

  await handle(page, /Calendars/).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Show Timeline" }).click();
  expect(await order(page)).toEqual(["miniCalendar", "timeline", "calendars", "tasks"]);

  await handle(page, /Timeline/).press("Alt+ArrowUp");
  await handle(page, /Timeline/).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Reset sidebar layout" }).click();
  expect(await order(page)).toEqual(["miniCalendar", "timeline", "calendars", "tasks"]);
});
