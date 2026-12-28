import { expect, test } from "@playwright/test";

import {
  seed,
  openSection,
  openAppearance,
  stored,
  chooseLayout,
} from "./appearanceWorkspaceFixture";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("defers hiding the sidebar until the settings panel closes", async ({ page }) => {
  await seed(page, { motion: "off" });
  await openAppearance(page);
  await openSection(page, "Workspace");

  await chooseLayout(page, "Focus");
  await expect(page.locator(".app-shell")).toHaveAttribute("data-sidebar-visible", "true");

  await page.getByRole("button", { name: "Close settings" }).click();
  await expect(page.locator(".app-shell")).toHaveAttribute("data-sidebar-visible", "false");
});

test("hides and restores each panel independently", async ({ page }) => {
  await seed(page, { motion: "off" });
  await openAppearance(page);
  await openSection(page, "Workspace");

  const toolbarSwitch = page.getByRole("switch", { name: "Show toolbar" });

  await toolbarSwitch.scrollIntoViewIfNeeded();
  await toolbarSwitch.click();
  await expect(page.getByRole("banner")).toHaveCount(0);

  await page.getByRole("switch", { name: "Show context panel" }).click();
  await expect(page.getByRole("complementary", { name: "Context" })).toBeVisible();

  await toolbarSwitch.click();
  await expect(page.getByRole("banner")).toBeVisible();

  await openSection(page, "Calendar");
  await page.getByRole("switch", { name: "Show grid lines" }).click();
  await expect.poll(async () => (await stored(page)).showGridLines).toBe(false);
  await expect(page.locator("html")).toHaveAttribute("data-grid-lines", "false");
});

test("moves the sidebar to the right and keeps the calendar usable", async ({ page }) => {
  await seed(page, { sidebarPosition: "right" });
  await page.goto("/");

  await expect(page.locator(".app-shell")).toHaveAttribute("data-sidebar-position", "right");

  const [sidebar, workspace] = await page.evaluate(() => [
    document.querySelector(".app-shell__sidebar")!.getBoundingClientRect().left,
    document.querySelector(".app-shell__workspace")!.getBoundingClientRect().left,
  ]);

  expect(sidebar).toBeGreaterThan(workspace);
  await expect(page.getByRole("complementary", { name: "Sidebar" })).toBeVisible();
});

test("turns calendar grid lines off and on", async ({ page }) => {
  await seed(page, { showGridLines: false, startupView: "week", lastView: "week" });
  await page.goto("/");

  await expect(page.locator("html")).toHaveAttribute("data-grid-lines", "false");

  const hidden = await page
    .locator(".time-grid__slot")
    .first()
    .evaluate((node) => getComputedStyle(node).borderBottomColor);

  expect(hidden).toBe("rgba(0, 0, 0, 0)");
});

test("shows today as selected in the mini calendar", async ({ page }) => {
  await seed(page, { appearance: "light", accent: "#3b82f6" });
  await page.goto("/");

  const today = page
    .getByRole("group", { name: "Choose a date" })
    .locator('[data-today="true"][aria-pressed="true"]');

  await expect(today).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(page.locator(".mini-calendar__selection-indicator")).toHaveCSS(
    "background-color",
    "rgb(59, 130, 246)",
  );
});

test("keeps the calendar solid beside a translucent sidebar", async ({ page }) => {
  await seed(page, { appearance: "light" });
  await page.goto("/");

  const sidebar = page.locator(".app-shell__sidebar");
  const workspace = page.locator(".app-shell__workspace");

  await expect(sidebar).toHaveCSS("background-color", "rgb(245, 245, 247)");
  await page.evaluate(() => {
    document.documentElement.dataset.sidebarMaterial = "translucent";
  });

  await expect(sidebar).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(workspace).toHaveCSS("background-color", "rgb(255, 255, 255)");

  await page.setViewportSize({ width: 700, height: 900 });
  await expect(page.locator(".app-shell")).toHaveCSS("background-color", "rgb(255, 255, 255)");
});
