import { expect, test } from "@playwright/test";
import type { Locator } from "@playwright/test";

import { openCalendarAccounts } from "./calendarAccountsFixture";

const describe = (image: Locator) =>
  image.evaluate(async (element: HTMLImageElement) => {
    await element.decode();
    return {
      source: new URL(element.src).pathname,
      width: element.offsetWidth,
      height: element.offsetHeight,
      natural: element.naturalWidth,
    };
  });

for (const appearance of ["light", "dark"] as const) {
  test(`shows the same bundled artwork everywhere in ${appearance}`, async ({ page }) => {
    const remote: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).hostname !== "127.0.0.1") remote.push(request.url());
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await openCalendarAccounts(page, { appearance });

    const sidebar = await describe(
      page.getByRole("button", { name: "person@google.example" }).locator("img").first(),
    );
    await page.getByRole("button", { name: "Add calendar" }).click();
    const dialog = page.getByRole("dialog");
    for (const name of ["Google Calendar", "iCloud", "Nextcloud", "Fastmail", "Radicale"]) {
      const choice = dialog.getByRole("button", { name });
      const picked = await describe(choice.locator("img"));
      expect(picked).toMatchObject({ width: 24, height: 24 });
      expect(picked.natural).toBeGreaterThan(0);

      await choice.click();
      const heading = await describe(dialog.locator("img"));
      expect(heading).toEqual(picked);
      if (name === "Google Calendar") expect(sidebar.source).toBe(picked.source);
      await dialog.getByRole("button", { name: "Back" }).click();
    }
    await expect(dialog.getByRole("button", { name: /Outlook/ })).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "Other" }).locator("img")).toHaveCount(0);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("button", { name: "Accounts" }).click();
    const account = page.getByRole("article", { name: "person@google.example Google account" });
    expect(await describe(account.locator("img"))).toMatchObject({
      source: sidebar.source,
      width: 24,
      height: 24,
    });
    expect(remote).toEqual([]);
  });
}
