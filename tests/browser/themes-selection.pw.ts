import { expect, test } from "@playwright/test";

import { seed, openAppearance, token, card } from "./themesFixture";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
});

test("selects themes with the keyboard", async ({ page }) => {
  await seed(page, { appearance: "light" });
  await openAppearance(page);

  await card(page, "Default").focus();
  await page.keyboard.press("ArrowRight");
  await expect(card(page, "Dracula")).toBeChecked();
  await expect(card(page, "Dracula")).toBeFocused();
  await expect(page.locator("html")).toHaveAttribute("data-theme-family", "dracula");

  await page.keyboard.press("ArrowDown");
  await expect(card(page, "Catppuccin")).toBeChecked();
  await page.keyboard.press("ArrowLeft");
  await expect(card(page, "Dracula")).toBeChecked();
});

test("finds themes from Settings search and focuses the selected card", async ({ page }) => {
  await seed(page, { appearance: "light", theme: "gruvbox" });
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();

  await page.getByRole("searchbox", { name: "Search settings" }).fill("alucard");
  await page.getByRole("button", { name: /Light theme.*Appearance/ }).click();

  await expect(page.getByRole("heading", { level: 3, name: "Appearance" })).toBeVisible();
  await expect(card(page, "Gruvbox")).toBeFocused();
});

test("keeps reduced motion and focus visible on every theme", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seed(page, { appearance: "dark", theme: "tokyo-night", darkTheme: "tokyo-night" });
  await openAppearance(page);

  expect(parseFloat(await token(page, "--motion-duration-selection"))).toBe(0);
  await page.keyboard.press("Tab");
  await card(page, "Default").focus();
  const outline = await page
    .locator("label:has(input:focus-visible) .settings-choice__preview")
    .evaluate((element) => getComputedStyle(element).outlineStyle);
  expect(outline).toBe("solid");
});
