import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { openTasks } from "./tasksFixture";

const section = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("button", { name, exact: true });

for (const [profile, vimEnabled, keys] of [
  ["Vim", true, { next: "j", previous: "k", last: "Shift+G", enter: "l" }],
  ["standard", false, { next: "ArrowDown", previous: "ArrowUp", last: "End", enter: "ArrowRight" }],
] as const) {
  test(`moves through the Settings sections with ${profile} keys`, async ({ page }) => {
    await openTasks(page, { vimEnabled });
    await page.keyboard.press("ControlOrMeta+,");
    await expect(section(page, "General")).toBeFocused();

    await page.keyboard.press(keys.last);
    await expect(section(page, "About")).toBeFocused();
    await page.keyboard.press("Home");
    await page.keyboard.press(keys.next);
    await page.keyboard.press(keys.next);
    await page.keyboard.press(keys.previous);
    await expect(section(page, "Accounts")).toBeFocused();
    await page.keyboard.press(keys.next);

    await page.keyboard.press(keys.enter);
    await expect(page.getByRole("heading", { level: 3, name: "Calendar" })).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => Boolean(document.activeElement?.closest(".settings-panel__body"))),
      )
      .toBe(true);

    await page.keyboard.press("Escape");
    await expect(page.getByRole("region", { name: "Settings" })).toBeHidden();
  });
}

test("the arrow keys go on from a clicked section", async ({ page }) => {
  await openTasks(page, { vimEnabled: false });
  await page.keyboard.press("ControlOrMeta+,");
  await section(page, "Calendar").click();
  await page.keyboard.press("ArrowDown");
  await expect(section(page, "Tasks")).toBeFocused();
});

test("letters stay plain in the Settings navigation with standard keys", async ({ page }) => {
  await openTasks(page, { vimEnabled: false });
  await page.keyboard.press("ControlOrMeta+,");
  await page.keyboard.press("j");
  await expect(section(page, "General")).toBeFocused();
});

test("a search result focuses a switch that is already on", async ({ page }) => {
  await openTasks(page, { vimEnabled: true, showWeekNumbers: true });
  await page.keyboard.press("ControlOrMeta+,");
  await page.keyboard.press("/");
  await page.keyboard.type("week numbers");
  await page.keyboard.press("Enter");
  await expect(page.locator("#settings-calendar-week-numbers").getByRole("switch")).toBeFocused();
});
