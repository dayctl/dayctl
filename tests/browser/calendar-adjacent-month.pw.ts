import { expect, test } from "@playwright/test";

import { openOverlapCalendar } from "./overlapFixture";

const adjacentDay = "2025-12-30";

test("opening an event in an adjacent-month cell preserves the visible month", async ({ page }) => {
  await openOverlapCalendar(
    page,
    [
      {
        id: "prev-month",
        title: "Legacy planning",
        day: adjacentDay,
        start: "09:00",
        end: "10:00",
      },
    ],
    { view: "month" },
  );

  const heading = page.locator("h1");
  await expect(heading).toContainText("January 2026");

  const cell = page.locator(
    `[data-pager-current] [data-gesture="day"][data-date="${adjacentDay}"]`,
  );
  await expect(cell).toHaveAttribute("data-outside", "true");

  await page
    .locator('[data-pager-current] [data-gesture="event"][data-event-id="prev-month"]')
    .click();

  await expect(page.getByRole("dialog", { name: "Event details" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Legacy planning" })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Event details" })).toBeHidden();

  await expect(heading).toContainText("January 2026");
});

test("opening an adjacent-month event through the overflow menu preserves the visible month", async ({
  page,
}) => {
  const events = Array.from({ length: 10 }, (_, index) => ({
    id: `prev-month-${index}`,
    title: `Legacy ${index}`,
    day: adjacentDay,
    start: `${String(8 + index).padStart(2, "0")}:00`,
    end: `${String(9 + index).padStart(2, "0")}:00`,
  }));

  await openOverlapCalendar(page, events, { view: "month" });

  const heading = page.locator("h1");
  await expect(heading).toContainText("January 2026");

  const cell = page.locator(
    `[data-pager-current] [data-gesture="day"][data-date="${adjacentDay}"]`,
  );
  await expect(cell).toHaveAttribute("data-outside", "true");

  const more = cell.getByRole("button", { name: /more events/ });
  await expect(more).toBeInViewport();
  await more.click();

  await page.getByRole("menuitem", { name: /Legacy 9/ }).click();

  await expect(page.getByRole("dialog", { name: "Event details" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Legacy 9" })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Event details" })).toBeHidden();

  await expect(heading).toContainText("January 2026");
});
