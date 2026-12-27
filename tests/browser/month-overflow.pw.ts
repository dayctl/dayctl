import { expect, test } from "@playwright/test";

import { openOverlapCalendar } from "./overlapFixture";

const events = Array.from({ length: 12 }, (_, index) => ({
  id: `busy-${index}`,
  title: `Busy ${index}`,
  day: "2026-01-07",
  start: `${String(8 + index).padStart(2, "0")}:00`,
  end: `${String(9 + index).padStart(2, "0")}:00`,
}));

test(
  "lists a full day from the month cell and opens the chosen event",
  { tag: "@smoke" },
  async ({ page }) => {
    await openOverlapCalendar(page, events, { view: "month" });
    const current = page.locator("[data-pager-current]");
    const cell = current.locator('[data-date="2026-01-07"]');
    const more = cell.getByRole("button", { name: /more events/ });

    await expect(more).toBeInViewport();
    await more.click();
    await expect(page.getByRole("menuitem")).toHaveCount(events.length + 1);
    await page.getByRole("menuitem", { name: /Busy 11/ }).click();

    await expect(page.getByRole("dialog", { name: "Event details" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Busy 11" })).toBeVisible();
  },
);
