import { expect, test } from "@playwright/test";

import { addTask, openTasks, row, titles } from "./tasksFixture";

test("switching keeps the calendar where it was and silences its keys @smoke", async ({ page }) => {
  await openTasks(page, { vimEnabled: true });
  await page.keyboard.press("ControlOrMeta+1");
  const heading = page.locator("h1").first();
  await page.keyboard.press("Shift+L");
  const shown = await heading.textContent();

  await page.keyboard.press("ControlOrMeta+2");
  await expect(page.getByRole("treegrid")).toBeVisible();
  for (const key of ["l", "l", "Shift+L", "t"]) await page.keyboard.press(key);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.keyboard.press("ControlOrMeta+1");
  await expect(heading).toHaveText(shown ?? "");
});

test("search finds a task from the calendar and opens it", async ({ page }) => {
  await openTasks(page, { vimEnabled: false });
  await page.keyboard.press("ControlOrMeta+Alt+1");
  await addTask(page, "ControlOrMeta+n", "Renew passport");
  await page.keyboard.press("ControlOrMeta+1");
  await expect(page.getByRole("treegrid")).not.toBeInViewport();

  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox").fill("passport");
  await page.getByRole("option", { name: /Renew passport/ }).click();
  await expect(row(page, "Renew passport")).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Task details" })).toBeVisible();
});

test("a narrow window opens details over the list and returns to it", async ({ page }) => {
  await openTasks(page, { vimEnabled: false });
  await page.setViewportSize({ width: 420, height: 760 });
  await expect(page.locator(".app-sidebar")).toHaveCount(0);
  await addTask(page, "ControlOrMeta+n", "Water plants");
  await expect.poll(() => titles(page)).toEqual(["Water plants"]);

  await row(page, "Water plants").dblclick();
  await expect(page.getByRole("textbox", { name: "Task title" })).toBeVisible();
  await page
    .getByRole("dialog", { name: "Task details" })
    .getByRole("button", { name: "Close", exact: true })
    .click();
  await expect(row(page, "Water plants")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test("the details panel leaves the task column its full width in a large window", async ({
  page,
}) => {
  await openTasks(page, { vimEnabled: true });
  await page.setViewportSize({ width: 2400, height: 900 });
  await addTask(page, "a", "Water plants");
  const column = page.locator(".task-header");
  const before = await column.boundingBox();

  await page.keyboard.press("i");
  await expect(page.getByRole("complementary", { name: "Task details" })).toBeVisible();
  const list = (await page.locator(".task-list").boundingBox())!;
  const after = (await column.boundingBox())!;

  expect(after.width).toBeCloseTo(before!.width, 0);
  expect(after.x + after.width / 2).toBeCloseTo(list.x + list.width / 2, 0);
});
