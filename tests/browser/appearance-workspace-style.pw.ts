import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import {
  seed,
  settings,
  openSection,
  openAppearance,
  stored,
  chooseLayout,
} from "./appearanceWorkspaceFixture";

async function pick(page: Page, label: string, option: string) {
  await page
    .getByRole("group", { name: label })
    .getByRole("button", { name: option, exact: true })
    .click();
}

const token = (page: Page, name: string) =>
  page.evaluate(
    (variable) => getComputedStyle(document.documentElement).getPropertyValue(variable).trim(),
    name,
  );

async function choose(page: Page, field: string, option: string) {
  const control = page.getByRole("combobox", { name: field });

  await control.scrollIntoViewIfNeeded();
  await control.click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("organizes appearance into the documented sections", async ({ page }) => {
  await seed(page, { motion: "off" });
  await openAppearance(page);
  await expect(page.locator(".settings-modes")).toHaveCSS("display", "grid");

  const section = (name: string) => settings(page).getByRole("region", { name, exact: true });
  const advanced = ["Themes", "Typography", "Spacing and shape"];

  for (const name of ["Color", "Events", "Motion", ...advanced]) {
    await expect(section(name)).toBeVisible();
  }

  await page.getByRole("switch", { name: "Advanced settings" }).click();

  for (const name of advanced) await expect(section(name)).toHaveCount(0);
  await expect(section("Color")).toBeVisible();
});

test("applies density, radius and accent as tokens without a reload", async ({ page }) => {
  await seed(page, { appearance: "light", theme: "nord" });
  await openAppearance(page);

  await pick(page, "Density", "Compact");
  await expect(page.locator("html")).toHaveAttribute("data-density", "compact");

  await choose(page, "Corner radius", "Square");
  await expect.poll(() => token(page, "--radius-base")).toBe("0px");

  const themeAccent = await token(page, "--accent");
  const accents = page.getByRole("radiogroup", { name: "Accent color" }).locator("label");
  await accents.filter({ hasText: "Blue" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-accent", "custom");
  await expect.poll(() => token(page, "--accent")).toBe("#0a7aff");

  await accents.filter({ hasText: "Theme" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-accent", "custom");
  await expect.poll(() => token(page, "--accent")).toBe(themeAccent);
});

test("keeps an accent readable by deriving its foreground", async ({ page }) => {
  await seed(page, { accent: "#111827" });
  await page.goto("/");

  const [accent, foreground] = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);

    return [
      style.getPropertyValue("--accent").trim(),
      style.getPropertyValue("--accent-foreground"),
    ];
  });

  expect(accent).toBe("#111827");
  expect(foreground).not.toBe("");
});

test("switches layout presets and restores the default", async ({ page }) => {
  await seed(page, { motion: "off" });
  await openAppearance(page);
  await openSection(page, "Workspace");

  await chooseLayout(page, "Focus");
  await expect.poll(async () => (await stored(page)).showToolbar).toBe(false);
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Focus" })).toBeChecked();

  await chooseLayout(page, "Classic");
  await expect(page.getByRole("banner")).toBeVisible();
  await expect.poll(async () => (await stored(page)).eventStyle).toBe("classic");
  await expect(page.locator("html")).toHaveAttribute("data-density", "compact");
});

test("keeps appearance reachable with the keyboard only", async ({ page }) => {
  await seed(page);
  await openAppearance(page);

  const compact = page
    .getByRole("group", { name: "Density" })
    .getByRole("button", { name: "Compact" });

  await compact.focus();
  await page.keyboard.press("Enter");

  await expect
    .poll(() => page.locator("html").getAttribute("data-density"))
    .not.toBe("comfortable");
  await expect(compact).toBeFocused();
});

for (const appearance of ["light", "dark"] as const) {
  test(`applies a custom accent with the ${appearance} theme`, async ({ page }) => {
    await seed(page, { appearance, accent: "#3b82f6" });
    await page.goto("/");

    await expect.poll(() => token(page, "--accent")).toBe("#3b82f6");
    await expect
      .poll(() => token(page, "--interactive-pressed"))
      .toBe(await token(page, "--accent-subtle"));
  });
}

test("strengthens borders and text when more contrast is requested", async ({ page }) => {
  await page.emulateMedia({ contrast: "more" });
  await seed(page, { appearance: "dark" });
  await page.goto("/");

  await expect.poll(() => token(page, "--border")).toBe(await token(page, "--border-strong"));
  await expect
    .poll(() => token(page, "--text-secondary"))
    .toBe(await token(page, "--text-primary"));
});

test("fits the settings beside the calendar without sideways scrolling", async ({ page }) => {
  await seed(page);
  await openAppearance(page);

  const body = page.locator(".settings-panel__body");

  expect(await body.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
});
