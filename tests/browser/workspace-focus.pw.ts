import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { addTask, openTasks, row } from "./tasksFixture";

const hiddenFocus = (page: Page) =>
  page.evaluate(() =>
    Boolean(document.activeElement?.closest('[aria-hidden="true"], [data-active="false"]')),
  );
const focusedDay = (page: Page) =>
  page.evaluate(() => document.activeElement?.getAttribute("aria-label"));

for (const vimEnabled of [true, false]) {
  const keys = vimEnabled ? "Vim" : "standard";

  test(`focus never stays in the workspace that was left with ${keys} keys`, async ({ page }) => {
    await openTasks(page, { vimEnabled, startupView: "week" });
    for (const title of ["One", "Two"]) {
      await addTask(page, vimEnabled ? "a" : "ControlOrMeta+n", title);
    }
    await expect(row(page, "Two")).toBeFocused();

    await page.keyboard.press("ControlOrMeta+1");
    await expect.poll(() => hiddenFocus(page)).toBe(false);
    await page.locator("[data-pager-current] .time-grid__day-header").nth(3).focus();
    const day = await focusedDay(page);
    await page.keyboard.press("ControlOrMeta+2");
    await expect(row(page, "Two")).toBeFocused();
    await page.keyboard.press("ControlOrMeta+1");
    await expect.poll(() => focusedDay(page)).toBe(day);
  });
}

test("a palette command that changes the workspace moves focus with it", async ({ page }) => {
  await openTasks(page, { vimEnabled: true });
  await addTask(page, "a", "One");

  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "Command palette" }).fill("open cal");
  await page
    .getByRole("option")
    .filter({ hasText: /Open calendar/ })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".workspace-pane [role=treegrid]")).not.toBeInViewport();
  expect(await hiddenFocus(page)).toBe(false);
});

test("a control in the hidden workspace cannot be pressed", async ({ page }) => {
  await openTasks(page, { vimEnabled: false });
  await addTask(page, "ControlOrMeta+n", "One");
  await page.getByRole("checkbox", { name: /One/ }).focus();

  await page.keyboard.press("ControlOrMeta+1");
  await page.keyboard.press("Space");
  await page.keyboard.press("ControlOrMeta+2");
  await expect(row(page, "One")).not.toHaveAttribute("data-completed", "true");
});

for (const vimEnabled of [true, false]) {
  test(`the list keeps the keys after a title was left, Vim ${vimEnabled ? "on" : "off"}`, async ({
    page,
  }) => {
    const [up, down] = vimEnabled ? ["k", "j"] : ["ArrowUp", "ArrowDown"];
    await openTasks(page, { vimEnabled });
    for (const title of ["One", "Two", "Three"]) {
      await addTask(page, vimEnabled ? "a" : "ControlOrMeta+n", title);
    }

    await page.keyboard.press(up);
    await page.keyboard.press(up);
    const field = page.getByRole("textbox", { name: "Task title" });
    await page.keyboard.press("Enter");
    await expect(field).toBeFocused();
    await page.keyboard.press("Escape");
    await page.keyboard.press(down);
    await expect(field).toHaveValue("Two");
    await expect(row(page, "Two")).toBeFocused();
    await page.keyboard.press(down);
    await expect(row(page, "Three")).toBeFocused();
  });
}
