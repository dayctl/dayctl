import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { addTask, openTasks, row, titles } from "./tasksFixture";

const focusedRegion = (page: Page) =>
  page.evaluate(
    () => document.activeElement?.closest<HTMLElement>("[data-region]")?.dataset.region,
  );

async function type(page: Page, keys: string) {
  for (const key of keys.split(" ")) await page.keyboard.press(key);
}

test("reaches every task region with the keyboard and comes back @smoke", async ({ page }) => {
  await openTasks(page, { vimEnabled: true });
  await addTask(page, "a", "Water plants #home");

  await type(page, "g v");
  expect(await focusedRegion(page)).toBe("views");
  await type(page, "j Enter");
  await expect(page.locator(".task-sidebar__link[aria-current=page]")).toHaveText(/Upcoming/);

  await type(page, "g #");
  expect(await focusedRegion(page)).toBe("tags");
  await type(page, "Enter");
  await expect.poll(() => titles(page)).toEqual(["Water plants"]);

  await type(page, "l");
  await expect(row(page, "Water plants")).toBeFocused();
  await type(page, "g d");
  expect(await focusedRegion(page)).toBe("details");
  await type(page, "j h");
  await expect(row(page, "Water plants")).toBeFocused();
});

test("shows what can follow a prefix, using the configured keys", async ({ page }) => {
  await openTasks(page, { vimEnabled: true });
  const status = page.getByRole("contentinfo");

  await page.keyboard.press("g");
  await expect(status).toContainText("Views");
  await expect(status).toContainText("Lists");
  await page.keyboard.press("Escape");
  await expect(status).not.toContainText("Views");
});

test("recognizes list, tag and priority while a task is typed", async ({ page }) => {
  await openTasks(page, { vimEnabled: true });
  await page.keyboard.press("a");
  await page.keyboard.type("Fix #12 at 5 #focus !high");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Second task");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");

  await expect.poll(() => titles(page)).toEqual(["Fix #12 at 5", "Second task"]);
  await expect(row(page, "Fix #12 at 5")).toContainText("focus");
  await expect(row(page, "Fix #12 at 5").locator("[data-priority=high]")).toBeVisible();
});

test("Enter takes the highlighted suggestion and a window switch keeps the draft", async ({
  page,
}) => {
  await openTasks(page, { vimEnabled: true });
  await addTask(page, "a", "Water plants #home");

  await page.keyboard.press("a");
  await page.keyboard.type("Review release #ho");
  await page.keyboard.press("Enter");
  await page.keyboard.type("!hi");
  await page.keyboard.press("Enter");
  const draft = page.getByRole("combobox", { name: "New task" });
  await draft.evaluate((input) =>
    input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })),
  );
  await expect(draft).toHaveValue("Review release ");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");

  await expect(row(page, "Review release")).toContainText("home");
  await expect(row(page, "Review release").locator("[data-priority=high]")).toBeVisible();
});

test("filters by text and tag, then clears back to the list", async ({ page }) => {
  await openTasks(page, { vimEnabled: true });
  await addTask(page, "a", "Water plants #home");
  await addTask(page, "a", "Write report #work");

  await page.keyboard.press("f");
  await page.keyboard.type("#home ");
  await expect.poll(() => titles(page)).toEqual(["Water plants"]);
  await page.keyboard.press("Enter");
  await expect(row(page, "Water plants")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await titles(page)).length).toBe(2);
});

test("plans a day beside the tasks without a second calendar", async ({ page }) => {
  await openTasks(page, { vimEnabled: true, taskLayout: "planning" });
  await addTask(page, "a", "Water plants");

  const plan = page.getByRole("complementary", { name: "Day plan" });
  await expect(plan).toBeVisible();
  await row(page, "Water plants").click();
  await plan.locator("[data-pager-current] .time-grid__day").first().dblclick();
  await expect(plan.locator('[data-task="block"]')).toHaveCount(1);
});
