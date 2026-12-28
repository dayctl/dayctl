import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { callsTo, openCalendarAccounts } from "./calendarAccountsFixture";
import type { FixtureBridge } from "./overlapBridge";

async function open(page: Page, appearance: "light" | "dark", managesCalendars = true) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openCalendarAccounts(page, { appearance });
  await page.addInitScript((manages) => {
    const { handlers } = (window as unknown as { fixture: FixtureBridge }).fixture;
    const list = handlers.list_accounts as () => object[];
    Object.assign(handlers, {
      list_accounts: () => list().map((item) => ({ ...item, managesCalendars: manages })),
      open_project_page: () => null,
    });
  }, managesCalendars);
  await page.reload();
  await page.getByRole("checkbox", { name: "Show Reading" }).waitFor();
}

for (const appearance of ["light", "dark"] as const) {
  test(`opens official pages from About in ${appearance} mode`, async ({ page }) => {
    await open(page, appearance);
    await page.getByRole("button", { name: "Settings", exact: true }).first().click();
    const settings = page.getByRole("region", { name: "Settings" });
    await settings.getByRole("button", { name: "About" }).first().click();
    for (const name of ["Website", "Privacy Policy", "GitHub repository"]) {
      await settings.getByRole("link", { name }).press("Enter");
    }
    expect(await callsTo(page, "open_project_page")).toEqual([
      { page: "website" },
      { page: "privacy" },
      { page: "repository" },
    ]);
  });

  test(`explains Google data use in a short ${appearance} window`, async ({ page }) => {
    await open(page, appearance);
    await page.getByRole("button", { name: "Add calendar" }).click();
    await page.getByRole("button", { name: "Google Calendar" }).press("Enter");
    await page.setViewportSize({ width: 400, height: 520 });
    const dialog = page.getByRole("dialog", { name: "Connect Google Calendar" });
    await expect(dialog.getByText("does not encrypt")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Open browser" })).toBeInViewport();
    await dialog.getByRole("link", { name: "Privacy Policy" }).press("Enter");
    expect(await callsTo(page, "open_project_page")).toEqual([{ page: "privacy" }]);
    expect(await callsTo(page, "connect_google")).toEqual([]);
  });

  test(`explains sharing permissions in ${appearance} mode`, async ({ page }) => {
    await open(page, appearance, false);
    await page.getByRole("button", { name: "Work actions" }).click();
    await page.getByRole("menuitem", { name: "Share…" }).click();
    const dialog = page.getByRole("dialog", { name: "Share Work" });
    await expect(dialog).toContainText("see and change who has access");
    await expect(dialog.getByRole("link", { name: "Privacy Policy" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Allow in browser" })).toBeVisible();
  });
}
