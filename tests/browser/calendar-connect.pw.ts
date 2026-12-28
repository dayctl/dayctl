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

test("keeps an unsaved event while calendars are set up or shared", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openCalendarAccounts(page);
  await page.getByRole("button", { name: "New event" }).first().click();
  const title = page.getByRole("textbox", { name: "Event title" });
  await title.fill("Unsaved plan");

  const visits = [
    () => page.getByRole("button", { name: "Add calendar" }).click(),
    async () => {
      await page.getByRole("button", { name: "Work actions" }).click();
      await page.getByRole("menuitem", { name: "Share…" }).click();
    },
  ];
  for (const visit of visits) {
    await visit();
    await expect(page.getByRole("dialog", { name: /Add calendar|Share Work/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: /Add calendar|Share Work/ })).toHaveCount(0);
    await expect(title).toHaveValue("Unsaved plan");
  }
});

for (const appearance of ["light", "dark"] as const) {
  test(`setup and sharing stay inside a narrow ${appearance} window`, async ({ page }) => {
    await page.emulateMedia({ contrast: "more", reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1280, height: 520 });
    await openCalendarAccounts(page, { appearance, animationsEnabled: true });
    const fits = async () => {
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      const box = (await dialog.boundingBox())!;
      const viewport = page.viewportSize()!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
      expect(await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
      expect(
        await dialog.evaluate(
          (node) =>
            node.getAnimations({ subtree: true }).filter(({ playState }) => playState === "running")
              .length,
        ),
      ).toBe(0);
    };

    await page.getByRole("button", { name: "Add calendar" }).click();
    await page.setViewportSize({ width: 400, height: 520 });
    await fits();
    await page.getByRole("button", { name: "iCloud" }).click();
    await fits();
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1280, height: 520 });
    await page.getByRole("button", { name: "Work actions" }).press("Enter");
    await page.getByRole("menuitem", { name: "Share…" }).press("Enter");
    await fits();
  });
}
