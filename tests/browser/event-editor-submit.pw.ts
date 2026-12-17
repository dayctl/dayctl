import { expect, test, type Page } from "@playwright/test";

async function openEditor(page: Page) {
  await page.goto("/");
  await page
    .getByRole("button", { name: /New event/ })
    .first()
    .click();
  const form = page.getByRole("form", { name: /event/i });
  await form.getByRole("textbox", { name: "Event title" }).fill("Submitted");
  return form;
}

const fields = ["title", "startTime", "endTime", "startDate", "endDate", "location", "description"];

test("Control+Enter saves an edited event", async ({ page }) => {
  const form = await openEditor(page);
  await page.keyboard.press("Control+Enter");
  await expect(form).toBeHidden();
  await page
    .getByRole("button", { name: /Submitted/ })
    .first()
    .click();
  await page.getByRole("button", { name: /^Edit/ }).click();
  await page.getByRole("textbox", { name: "Event title" }).fill("Renamed");
  await page.keyboard.press("Control+Enter");
  await expect(page.getByRole("button", { name: /Renamed/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Submitted/ })).toHaveCount(0);
});

test("an invalid event stays open", async ({ page }) => {
  const form = await openEditor(page);
  await form.getByRole("textbox", { name: "Event title" }).fill("");
  await page.keyboard.press("Meta+Enter");
  await expect(form).toBeVisible();
});

for (const field of fields) {
  for (const shortcut of ["Meta+Enter", "Control+Enter"]) {
    test(`${shortcut} saves once after clicking ${field}`, async ({ page }) => {
      const form = await openEditor(page);
      const target = form.locator(`[data-editor-field="${field}"]`);
      const input = target.locator("input").first();
      await ((await input.count()) ? input : target).click();
      await page.keyboard.press(shortcut);
      await page.keyboard.press(shortcut);
      await expect(form).toBeHidden({ timeout: 2000 });
      const monthAndTimeline = 2;
      await expect(page.getByRole("button", { name: /Submitted/ })).toHaveCount(monthAndTimeline);
    });
  }
}
