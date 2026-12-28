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

export async function prepare(page: Page) {
  await page.clock.install({ time: new Date("2026-01-05T12:00:00") });
  await page.addInitScript((preferences) => {
    localStorage.setItem("dayctl.preferences.v1", JSON.stringify(preferences));
  }, PREFERENCES);
  await page.setViewportSize({ width: 1280, height: 900 });
}

export async function openEditor(page: Page, title: string) {
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Week calendar" })).toBeVisible();
  await page.getByRole("button", { name: "New event" }).first().click();
  await expect(page.getByRole("dialog", { name: "New event" })).toBeVisible();
  await page.getByLabel("Event title").fill(title);
}

export async function choose(page: Page, select: string, option: string) {
  await page.getByRole("combobox", { name: select, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}
