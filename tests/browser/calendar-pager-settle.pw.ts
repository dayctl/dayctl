import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { openOverlapCalendar } from "./overlapFixture";

async function nextPeriod(page: Page, times = 1) {
  const next = page.getByRole("button", { name: "Next period" });
  for (let index = 0; index < times; index += 1) {
    await next.click();
  }
}

function trackTransform(page: Page) {
  return page
    .locator(".month-view__pager [data-pager-track]")
    .evaluate((element) => (element as HTMLElement).style.transform);
}

async function wheelAcrossBoundary(page: Page) {
  const pager = page.locator(".month-view__pager");
  const bounds = await pager.boundingBox();
  expect(bounds).not.toBeNull();

  await page.evaluate(() => {
    const received = { wheel: 0 };
    window.addEventListener("wheel", (event) => (received.wheel += event.deltaX), true);
    Object.assign(window, { received });
  });
  await page.mouse.move(bounds!.x + bounds!.width / 2, bounds!.y + bounds!.height / 2);
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  for (let step = 0; step < 5; step += 1) {
    await page.mouse.wheel(bounds!.width * 0.22, 0);
  }
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { received: { wheel: number } }).received.wheel),
    )
    .toBeGreaterThan(bounds!.width);
  await page.clock.runFor(400);
  await page.clock.resume();
}

function denseEvents() {
  return [
    { id: "anchor", title: "Anchor", day: "2026-01-05", start: "09:00", end: "10:00" },
    ...Array.from({ length: 10 }, (_, index) => ({
      id: `dense-${index}`,
      title: `Dense ${index}`,
      day: "2027-01-20",
      start: `${String(8 + index).padStart(2, "0")}:00`,
      end: `${String(9 + index).padStart(2, "0")}:00`,
    })),
  ];
}

test("month view keeps continuous scrolling with a valid, non-stale geometry when snapping is disabled", async ({
  page,
}) => {
  await openOverlapCalendar(page, denseEvents(), { view: "month" });
  await nextPeriod(page, 11);

  const heading = page.locator("h1");
  await expect(heading).toContainText("December 2026");

  await wheelAcrossBoundary(page);

  await expect(heading).toContainText("January 2027");

  const current = page.locator("[data-pager-current]");
  await expect(current).toHaveAttribute("data-pager-date", "2027-01-01");

  const weekdays = current.locator("xpath=..").locator(".month-view__weekdays span");
  await expect(weekdays.first()).toBeVisible();

  const dayCell = current.locator('[data-gesture="day"][data-date="2027-01-20"]');
  await expect(dayCell).toBeVisible();
  const cellBox = await dayCell.boundingBox();
  const currentBox = await current.boundingBox();
  expect(cellBox).not.toBeNull();
  expect(currentBox).not.toBeNull();
  expect(cellBox!.x).toBeGreaterThanOrEqual(currentBox!.x - 1);
  expect(cellBox!.x + cellBox!.width).toBeLessThanOrEqual(currentBox!.x + currentBox!.width + 1);

  const event = page.locator(
    '[data-pager-current] [data-gesture="event"][data-event-id="dense-0"]',
  );
  await expect(event).toBeVisible();
  await event.click();
  await expect(page.getByRole("dialog", { name: "Event details" })).toBeVisible();
  await expect(heading).toContainText("January 2027");
});

test("enabling snap in Settings makes month view settle to a complete month, and the switch takes effect without a restart", async ({
  page,
}) => {
  await openOverlapCalendar(page, denseEvents(), { view: "month" });
  await nextPeriod(page, 11);

  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await page
    .getByRole("region", { name: "Settings" })
    .getByRole("button", { name: "Calendar", exact: true })
    .click();

  const snapSwitch = page.getByRole("switch", { name: "Snap to period" });
  await expect(snapSwitch).toHaveAttribute("aria-checked", "false");
  await snapSwitch.click();
  await expect(snapSwitch).toHaveAttribute("aria-checked", "true");

  const heading = page.locator("h1");
  await expect(heading).toContainText("December 2026");

  await wheelAcrossBoundary(page);

  await expect(heading).toContainText("January 2027");
  await expect.poll(() => trackTransform(page)).toBe("");

  const current = page.locator("[data-pager-current]");
  const pagerBounds = (await page.locator(".month-view__pager").boundingBox())!;
  await expect.poll(async () => (await current.boundingBox())!.x).toBeCloseTo(pagerBounds.x, 0);
  expect((await current.boundingBox())!.width).toBeCloseTo(pagerBounds.width, 0);

  for (const otherPage of await page.locator("[data-pager-page]:not([data-pager-current])").all()) {
    await expect.poll(() => otherPage.getAttribute("data-pager-visible")).not.toBe("true");
  }
});

test("disabling snap after enabling it restores continuous scrolling immediately", async ({
  page,
}) => {
  await openOverlapCalendar(page, [], { view: "month" });

  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await page
    .getByRole("region", { name: "Settings" })
    .getByRole("button", { name: "Calendar", exact: true })
    .click();
  const snapSwitch = page.getByRole("switch", { name: "Snap to period" });

  await snapSwitch.click();
  await expect(snapSwitch).toHaveAttribute("aria-checked", "true");
  await snapSwitch.click();
  await expect(snapSwitch).toHaveAttribute("aria-checked", "false");

  const heading = page.locator("h1");
  await expect(heading).toContainText("January 2026");

  await wheelAcrossBoundary(page);

  await expect(heading).toContainText("February 2026");
  expect(await trackTransform(page)).not.toBe("");
});
