import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { openCalendarAccounts } from "./calendarAccountsFixture";

const wide = { width: 1280, height: 800 };
const narrow = { width: 600, height: 800 };

async function openSharing(page: Page) {
  await page.getByRole("button", { name: "Work actions" }).press("Enter");
  await page.getByRole("menuitem", { name: "Share…" }).press("Enter");
  return page.getByRole("dialog", { name: "Share Work" });
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize(wide);
  await openCalendarAccounts(page);
});

test("sharing keeps its form and results while the window is resized", async ({ page }) => {
  const dialog = await openSharing(page);
  const email = dialog.getByLabel("Email address");
  const permission = dialog.getByRole("combobox", { name: "Access for the new person" });
  await dialog.getByRole("button", { name: "Select all" }).click();
  await email.fill("new@example.com");
  await permission.click();
  await page.getByRole("option", { name: "Can edit" }).click();

  for (const size of [narrow, wide, narrow]) {
    await page.setViewportSize(size);
    await expect(page.locator("#app-sidebar")).toHaveCount(size === narrow ? 0 : 1);
    await expect(email).toHaveValue("new@example.com");
    await expect(permission).toHaveText("Can edit");
    await expect(dialog.getByRole("checkbox", { name: "Share Plans" })).toBeChecked();
  }

  await dialog.getByRole("button", { name: "Share 2 calendars" }).click();
  await expect(dialog.getByText("You are offline.")).toBeVisible();
  await page.setViewportSize(wide);
  await expect(dialog.getByText("You are offline.")).toBeVisible();
  await expect(dialog.getByText("Shared: Can edit")).toHaveCount(1);
  await page.setViewportSize(narrow);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("#main-content")).toBeFocused();
});

test("sharing stays usable over an unsaved event in a narrow window", async ({ page }) => {
  await page.getByRole("button", { name: "New event" }).first().click();
  const title = page.getByRole("textbox", { name: "Event title" });
  await title.fill("Unsaved plan");
  const dialog = await openSharing(page);
  await page.setViewportSize(narrow);
  await dialog.getByLabel("Email address").click();
  await page.keyboard.type("new@example.com");
  await expect(dialog.getByLabel("Email address")).toHaveValue("new@example.com");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(title).toHaveValue("Unsaved plan");
  await title.click();
  await page.keyboard.type(" B");
  await expect(title).toHaveValue("Unsaved plan B");
});

test("the palette shortcut leaves an unsaved event alone", async ({ page }) => {
  await page.getByRole("button", { name: "New event" }).first().click();
  const title = page.getByRole("textbox", { name: "Event title" });
  await title.fill("Unsaved plan");
  for (const target of [title, page.getByRole("switch", { name: "All day" })]) {
    await target.focus();
    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.getByRole("dialog", { name: "Command palette" })).toHaveCount(0);
    await expect(target).toBeFocused();
    await expect(title).toHaveValue("Unsaved plan");
  }
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(title).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+k");
  await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible();
});
