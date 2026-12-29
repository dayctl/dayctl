import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { addTask, openTasks, row } from "./tasksFixture";

const block = (page: Page, title: string) =>
  page.locator("[data-pager-current] .time-grid__event", { hasText: title });

async function openWeek(page: Page, vimEnabled: boolean) {
  await openTasks(page, { vimEnabled, startupView: "week" });
  await addTask(page, vimEnabled ? "a" : "ControlOrMeta+n", "Write report");
  await page.keyboard.press("ControlOrMeta+1");
  await expect(page.getByRole("treegrid")).not.toBeInViewport();
}

test("drags a task into the week, completes it and undoes that @smoke", async ({ page }) => {
  await openWeek(page, false);
  const source = (await page
    .locator("[data-task-drag]", { hasText: "Write report" })
    .boundingBox())!;
  const slots = page.locator('[data-pager-current] [data-gesture="slot"]');
  const slot = (await slots.nth(4).boundingBox())!;
  await page.mouse.move(source.x + 60, source.y + 10);
  await page.mouse.down();
  await page.mouse.move(source.x + 90, source.y + 20, { steps: 4 });
  await page.mouse.move(slot.x + 40, 480, { steps: 10 });
  await page.mouse.up();
  await expect(block(page, "Write report")).toHaveCount(1);

  await block(page, "Write report").click({ position: { x: 40, y: 8 } });
  await expect(page.getByRole("textbox", { name: "Task title" })).toHaveValue("Write report");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Delete");
  await expect(block(page, "Write report")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(block(page, "Write report")).toHaveCount(1);

  await page.keyboard.press("ControlOrMeta+2");
  await expect(row(page, "Write report")).toBeVisible();
});

test("places a task at the cursor with the keyboard", async ({ page }) => {
  await openWeek(page, true);
  await page.keyboard.press("s");
  await page.getByRole("combobox").fill("report");
  await page.keyboard.press("Enter");
  await expect(block(page, "Write report")).toHaveCount(1);
  await page.keyboard.press("u");
  await expect(block(page, "Write report")).toHaveCount(0);
});

test("hides blocks in the calendar without deleting them", async ({ page }) => {
  await openWeek(page, true);
  await page.keyboard.press("s");
  await page.getByRole("combobox").fill("report");
  await page.keyboard.press("Enter");
  await expect(block(page, "Write report")).toHaveCount(1);

  await page.keyboard.press("ControlOrMeta+,");
  await page.getByRole("button", { name: "Tasks", exact: true }).first().click();
  const shown = page.getByRole("switch", { name: "Show time blocks" });
  await shown.click();
  await expect(block(page, "Write report")).toHaveCount(0);
  await shown.click();
  await expect(block(page, "Write report")).toHaveCount(1);
});
