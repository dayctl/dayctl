import { expect, test } from "@playwright/test";

import { callsTo, openCalendarAccounts } from "./calendarAccountsFixture";

test("connects an account and chooses its calendars", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openCalendarAccounts(page);
  await page.getByRole("button", { name: "Add calendar" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: /Outlook/ })).toHaveCount(0);

  await expect(dialog.getByRole("button", { name: "Google Calendar" })).toBeFocused();
  for (const [key, name] of [
    ["ArrowRight", "iCloud"],
    ["ArrowDown", "Fastmail"],
    ["ArrowDown", "Radicale"],
    ["ArrowDown", "Other calendar server"],
    ["ArrowUp", "Radicale"],
    ["Home", "Google Calendar"],
    ["ArrowRight", "iCloud"],
  ]) {
    await page.keyboard.press(key);
    await expect(dialog.getByRole("button", { name })).toBeFocused();
  }
  await page.keyboard.press("Enter");

  await expect(page.getByRole("dialog", { name: "Connect iCloud" })).toBeVisible();
  await expect(dialog.getByText("account.apple.com")).toBeHidden();
  await dialog.getByText("Where do I get this password?").click();
  await expect(dialog.getByText("account.apple.com")).toBeVisible();
  await dialog.getByLabel("Apple Account email").fill("person@example.com");
  await dialog.getByLabel("App-specific password").fill("synthetic");
  await page.keyboard.press("Enter");

  await expect(page.getByRole("dialog", { name: "Choose calendars" })).toBeVisible();
  await expect(dialog.getByRole("checkbox")).toHaveCount(2);
  await dialog.getByRole("checkbox", { name: "Show Family" }).click();
  await expect(dialog.getByRole("checkbox", { name: "Show Family" })).not.toBeChecked();
  expect(await callsTo(page, "update_calendar_presentation")).toEqual([
    { update: { id: "Family", visible: false } },
  ]);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add calendar" })).toBeFocused();
  await expect(page.getByRole("checkbox", { name: "Show Home" })).toBeChecked();
});
