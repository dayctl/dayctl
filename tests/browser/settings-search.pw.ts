import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

const screenshotDirectory = "/tmp/dayctl-settings-search";

test("Settings search navigates controls and remains usable at narrow widths", async ({ page }) => {
  mkdirSync(screenshotDirectory, { recursive: true });
  await page.clock.install({ time: new Date("2026-01-05T12:00:00") });
  await page.addInitScript(() => {
    localStorage.setItem(
      "dayctl.preferences.v1",
      JSON.stringify({
        version: 1,
        appearance: "light",
        font: "system",
        startupView: "month",
        lastView: "month",
        firstDayOfWeek: "monday",
        timeFormat: "24h",
        dateFormat: "DD.MM.YYYY",
        eventDuration: 60,
        vimEnabled: true,
        visibleHours: { start: 8, end: 18 },
        automaticPatchUpdates: false,
      }),
    );
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await expect(page.getByRole("heading", { level: 3, name: "General" })).toBeVisible();
  await page.screenshot({ path: join(screenshotDirectory, "settings-normal.png") });

  const search = page.getByRole("searchbox", { name: "Search settings" });
  await search.fill("jetbrains mono");
  await expect(
    page.getByRole("button", { name: /Interface font(?! size).*Appearance/ }),
  ).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Settings sections" })).toBeHidden();
  await page.screenshot({ path: join(screenshotDirectory, "settings-results.png") });
  await page.getByRole("button", { name: /Interface font(?! size).*Appearance/ }).click();
  await expect(page.getByRole("heading", { level: 3, name: "Appearance" })).toBeVisible();
  await expect(page.locator("#settings-appearance-font-family")).toHaveClass(
    /settings-search-target/,
  );

  await search.fill("no-such-setting");
  await expect(page.getByText("No matching settings")).toBeVisible();
  await page.screenshot({ path: join(screenshotDirectory, "settings-empty.png") });
  await search.fill(":today");
  await page.getByRole("button", { name: /Go to today.*Keyboard/ }).click();
  await expect(page.getByRole("region", { name: "Other shortcuts" })).toBeVisible();
  await page.screenshot({ path: join(screenshotDirectory, "settings-keyboard.png") });

  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await page.getByRole("combobox", { name: "Color mode" }).click();
  await page.getByRole("option", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("combobox", { name: "Interface font", exact: true }).click();
  await page.getByRole("option", { name: "JetBrains Mono" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-font", "jetbrains-mono");
  await page.screenshot({ path: join(screenshotDirectory, "settings-dark-mono.png") });

  await page.getByRole("combobox", { name: "Interface font", exact: true }).click();
  await page.getByRole("option", { name: "System Default" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-font", "system");

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(search).toBeVisible();
  await search.fill("date format");
  await page.keyboard.press("a");
  await expect(page.getByRole("dialog", { name: "New event" })).toHaveCount(0);
  await search.fill("date format");
  await expect(page.getByRole("button", { name: /Date format.*General/ })).toBeVisible();
  const widths = await page.evaluate(() => ({
    workspace: document.querySelector<HTMLElement>(".settings-panel")!.scrollWidth,
    viewport: document.querySelector<HTMLElement>(".settings-panel")!.clientWidth,
  }));
  expect(widths.workspace).toBeLessThanOrEqual(widths.viewport);
});
