import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { addTask, openTasks, row } from "./tasksFixture";

const block = (page: Page) =>
  page.locator("[data-pager-current] .time-grid__event", { hasText: "Write report" });
const ghost = (page: Page) => page.locator("[data-pager-current] .time-grid__drag-preview");

test("places, adjusts, completes and undoes a task with Vim keys", async ({ page }) => {
  await openTasks(page, { vimEnabled: true, startupView: "week" });
  await addTask(page, "a", "Write report");
  await page.keyboard.press("P");
  await expect(ghost(page)).toBeVisible();
  await expect(page.getByText("PLACE TASK")).toBeVisible();

  const before = await ghost(page).textContent();
  await page.keyboard.press("4");
  await page.keyboard.press("j");
  await page.keyboard.press("J");
  await expect(ghost(page)).not.toHaveText(before ?? "");
  const label = await ghost(page).locator(".tabular-nums").first().textContent();
  await page.keyboard.press("Enter");
  await expect(ghost(page)).toHaveCount(0);
  await expect(block(page)).toHaveCount(1);
  await expect(block(page)).toContainText(label ?? "");

  await page.keyboard.press("P");
  await expect(ghost(page)).toBeVisible();
  await page.keyboard.press("j");
  await page.keyboard.press("Enter");
  await expect(block(page)).toHaveCount(1);
  await expect(block(page)).not.toContainText(label ?? "");

  await page.keyboard.press("u");
  await expect(block(page)).toContainText(label ?? "");
  await page.keyboard.press("u");
  await expect(block(page)).toHaveCount(0);
});

test("Escape gives up placing and returns to the task", async ({ page }) => {
  await openTasks(page, { vimEnabled: true, startupView: "week" });
  await addTask(page, "a", "Write report");
  await page.keyboard.press("P");
  await expect(ghost(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(row(page, "Write report")).toBeInViewport();
  await expect(row(page, "Write report")).toBeFocused();
});

test("places a task with standard keys", async ({ page }) => {
  await openTasks(page, { vimEnabled: false, startupView: "week" });
  await addTask(page, "ControlOrMeta+n", "Write report");
  await page.keyboard.press("ControlOrMeta+Shift+p");
  await expect(ghost(page)).toBeVisible();
  await expect(page.getByText("← ↑ ↓ →")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Alt+ArrowDown");
  await page.keyboard.press("Enter");
  await expect(block(page)).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(block(page)).toHaveCount(0);

  await page.keyboard.press("ControlOrMeta+2");
  await page.keyboard.press("ControlOrMeta+Shift+p");
  await expect(ghost(page)).toBeVisible();
  await page.locator('[data-pager-current] [data-gesture="slot"]').nth(5).dblclick();
  await expect(ghost(page)).toHaveCount(0);
  await expect(block(page)).toHaveCount(1);
});

test("reaches, completes and schedules tasks from the calendar sidebar", async ({ page }) => {
  await openTasks(page, { vimEnabled: true, startupView: "week" });
  await addTask(page, "a", "Write report");
  await addTask(page, "a", "Call the bank");
  await page.keyboard.press("ControlOrMeta+1");
  await page.keyboard.press("g");
  await page.keyboard.press("t");
  const titles = page.locator(".calendar-sidebar__task-title");
  await expect(titles.first()).toBeFocused();
  await page.keyboard.press("j");
  await expect(titles.nth(1)).toBeFocused();
  await page.keyboard.press("Space");
  await expect(titles).toHaveCount(1);
  await expect(titles.first()).toBeFocused();
  await page.keyboard.press("s");
  await expect(ghost(page)).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(titles).toHaveCount(0);
});

test("assigns a task to a slot from its menu", async ({ page }) => {
  await openTasks(page, { vimEnabled: false, startupView: "week" });
  await addTask(page, "ControlOrMeta+n", "Write report");
  await page.keyboard.press("ControlOrMeta+1");
  await page
    .locator('[data-pager-current] [data-gesture="slot"]')
    .nth(4)
    .click({ button: "right" });
  await page.getByRole("menuitem", { name: "Place a task" }).click();
  await page.keyboard.press("Enter");
  await expect(block(page)).toHaveCount(1);
});

test("focus stays on the task after switching back and forth", async ({ page }) => {
  await openTasks(page, { vimEnabled: true });
  await addTask(page, "a", "Write report");
  await addTask(page, "a", "Call the bank");
  await page.keyboard.press("k");
  for (let visit = 0; visit < 3; visit += 1) {
    await page.keyboard.press("ControlOrMeta+1");
    await expect(page.getByRole("treegrid")).not.toBeInViewport();
    await page.waitForTimeout(320);
    await page.keyboard.press("ControlOrMeta+2");
    await expect(row(page, "Write report")).toBeFocused();
    await page.waitForTimeout(320);
  }
});
