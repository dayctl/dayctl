import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

export const STORAGE_KEY = "dayctl.preferences.v1";

export async function seed(page: Page, preferences: Record<string, unknown>) {
  await page.addInitScript(
    ([key, value]) => {
      if (!localStorage.getItem(key as string)) {
        localStorage.setItem(key as string, JSON.stringify(value));
      }
    },
    [STORAGE_KEY, { version: 1, ...preferences }],
  );
}

export async function openAppearance(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await openThemes(page);
}

export async function openThemes(page: Page) {
  for (const label of ["Light theme", "Dark theme"]) {
    await page.locator("summary").filter({ hasText: label }).click();
    await expect(page.getByRole("radiogroup", { name: label })).toBeVisible();
  }
}

export const token = (page: Page, name: string) =>
  page.evaluate(
    (variable) => getComputedStyle(document.documentElement).getPropertyValue(variable).trim(),
    name,
  );

export const group = (page: Page, appearance: "light" | "dark" = "light") =>
  page.getByRole("radiogroup", { name: appearance === "dark" ? "Dark theme" : "Light theme" });

export const card = (page: Page, label: string, appearance: "light" | "dark" = "light") =>
  group(page, appearance).getByRole("radio", { name: new RegExp(`^${label}`) });
