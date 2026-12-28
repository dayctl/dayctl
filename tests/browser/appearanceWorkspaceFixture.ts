import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

export const STORAGE_KEY = "dayctl.preferences.v1";

export async function seed(page: Page, preferences: Record<string, unknown> = {}) {
  await page.addInitScript(
    ([key, value]) => {
      localStorage.setItem(key as string, JSON.stringify(value));
    },
    [STORAGE_KEY, { version: 1, ...preferences }],
  );
}

export const settings = (page: Page) => page.getByRole("region", { name: "Settings" });

export async function openSection(page: Page, name: string) {
  await settings(page).getByRole("button", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 3, name })).toBeVisible();
}

export async function openAppearance(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await openSection(page, "Appearance");
}

export const stored = (page: Page) =>
  page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!) as Record<string, unknown>,
    STORAGE_KEY,
  );

export const chooseLayout = (page: Page, label: string) =>
  page
    .getByRole("radiogroup", { name: "Layout" })
    .locator("label")
    .filter({ hasText: label })
    .click();
