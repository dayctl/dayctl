import { expect, test } from "@playwright/test";

import { expectReadable } from "./appearanceAudit";
import { openCalendarAccounts } from "./calendarAccountsFixture";

test("new dialogs stay still and readable with accessibility settings", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ contrast: "more", reducedMotion: "reduce" });
  await openCalendarAccounts(page, { appearance: "dark" });
  const dialog = page.getByRole("dialog");
  const expectStill = async () => {
    await expect(dialog).toBeVisible();
    const moving = await page.evaluate(
      () =>
        document.getAnimations().filter(({ effect }) => {
          const { duration, iterations } = effect!.getComputedTiming();
          return Number(duration) > 1 && iterations !== 0;
        }).length,
    );
    expect(moving).toBe(0);
    await expectReadable(dialog);
  };

  const add = page.getByRole("button", { name: "Add calendar" });
  await add.press("Enter");
  await expectStill();
  await page.keyboard.press("Escape");
  await expect(add).toBeFocused();

  const actions = page.getByRole("button", { name: "Work actions" });
  await actions.press("Enter");
  await page.getByRole("menuitem", { name: "Share…" }).press("Enter");
  await expectStill();
  await page.keyboard.press("Escape");
  await expect(actions).toBeFocused();
});
