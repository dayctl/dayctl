import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { addTask, openTasks, row, titles } from "./tasksFixture";

const heading = (page: Page) => page.locator(".workspace-pane[data-active='true'] h1");
const input = (page: Page) => page.getByPlaceholder("Type a command");
const error = (page: Page) => page.locator(".command-line__message[data-failed='true']");

async function command(page: Page, line: string) {
  await page.keyboard.press(":");
  await input(page).fill(line);
  await page.keyboard.press("Enter");
}

test(":tasks opens a view or list from either workspace", async ({ page }) => {
  await openTasks(page, { vimEnabled: true });
  await command(page, "list new Garden");
  await command(page, "tasks someday");
  await expect(heading(page)).toHaveText("Someday");
  await command(page, "tasks garden");
  await expect(heading(page)).toHaveText("Garden");

  await page.keyboard.press("ControlOrMeta+1");
  await command(page, "tasks someday");
  await expect(heading(page)).toHaveText("Someday");
  await page.keyboard.press("ControlOrMeta+1");
  await command(page, "tasks");
  await expect(heading(page)).toHaveText("Someday");
});

test("a due date refuses a time and keeps its day", async ({ page }) => {
  await openTasks(page, { vimEnabled: true, startupView: "week" });
  await addTask(page, "a", "Pay rent");
  await command(page, "task due today 14:30");
  await expect(error(page)).toContainText("A due date has no time.");
  await input(page).fill("task due today");
  await page.keyboard.press("Enter");
  await expect(row(page, "Pay rent")).toContainText("due Today");

  await page.keyboard.press("ControlOrMeta+1");
  const due = page.locator("[data-pager-current] [data-event-id^='task-due:']");
  await due.click();
  const day = await due.getAttribute("data-date");
  await command(page, "move 14:30");
  await expect(error(page)).toContainText("A due date has no time.");
  await input(page).press("Escape");
  await expect(due).toHaveAttribute("data-date", day!);
  await expect(page.locator("[data-pager-current] .time-grid__event")).toHaveCount(0);
});

test("renaming the shown tag keeps its tasks in view", async ({ page }) => {
  await openTasks(page, { vimEnabled: true });
  await addTask(page, "a", "Call #Émile");
  await addTask(page, "a", "Write #émile");
  const tag = page.getByRole("button", { name: /^émile \d/i });
  await tag.click();
  await expect.poll(async () => (await titles(page)).length).toBe(2);
  await page.getByRole("button", { name: "Émile actions" }).click();
  await page.getByRole("menuitem", { name: "Rename tag" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("family");
  await page.keyboard.press("Enter");
  await expect(heading(page)).toHaveText("family");
  await expect.poll(async () => (await titles(page)).length).toBe(2);
});
