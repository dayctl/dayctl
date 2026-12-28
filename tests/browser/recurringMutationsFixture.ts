import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

export const PREFERENCES = {
  version: 1,
  appearance: "light",
  startupView: "week",
  lastView: "week",
  firstDayOfWeek: "monday",
  timeFormat: "24h",
  dateFormat: "DD.MM.YYYY",
  eventDuration: 60,
  vimEnabled: false,
  visibleHours: { start: 6, end: 20 },
  automaticPatchUpdates: false,
};

export const chips = (page: Page, title: string) =>
  page.locator('[data-pager-current] [data-gesture="event"]').filter({
    has: page.getByText(title, { exact: true }),
  });

export async function openOccurrence(page: Page, title: string, index: number) {
  await chips(page, title).nth(index).click();
  await expect(page.getByRole("dialog", { name: "Event details" })).toBeVisible();
}
