import { expect, test } from "@playwright/test";

import { addTask, openTasks, row, titles } from "./tasksFixture";

test("works through a list with Vim keys only @smoke", async ({ page }) => {
  await openTasks(page, { vimEnabled: true });
  await page.keyboard.press("g");
  await page.keyboard.press("i");
  for (const title of ["First", "Second", "Third"]) await addTask(page, "a", title);
  await expect.poll(() => titles(page)).toEqual(["First", "Second", "Third"]);

  await page.keyboard.press("g");
  await page.keyboard.press("g");
  await expect(row(page, "First")).toBeFocused();
  await page.keyboard.press("2");
  await page.keyboard.press("j");
  await expect(row(page, "Third")).toBeFocused();

  await page.keyboard.press("Shift+K");
  await expect.poll(() => titles(page)).toEqual(["First", "Third", "Second"]);
  await page.keyboard.press("u");
  await expect.poll(() => titles(page)).toEqual(["First", "Second", "Third"]);

  await page.keyboard.press("v");
  await page.keyboard.press("k");
  await expect(page.locator('.task-row[aria-selected="true"]')).toHaveCount(2);
  await page.keyboard.press("p");
  await page.keyboard.press("3");
  await expect(page.getByRole("checkbox", { name: /high priority/i })).toHaveCount(2);

  await page.keyboard.press("Escape");
  await page.keyboard.press("Space");
  await expect(row(page, "Second")).toHaveAttribute("data-completed", "true");
  await page.keyboard.press("u");
  await expect(row(page, "Second")).not.toHaveAttribute("data-completed", "true");
});

test("works through a list with standard keys only", async ({ page }) => {
  await openTasks(page, { vimEnabled: false });
  await page.keyboard.press("ControlOrMeta+Alt+1");
  for (const title of ["First", "Second"]) await addTask(page, "ControlOrMeta+n", title);

  await page.keyboard.press("Home");
  await expect(row(page, "First")).toBeFocused();
  await page.keyboard.press("Shift+ArrowDown");
  await expect(page.locator('.task-row[aria-selected="true"]')).toHaveCount(2);
  await page.keyboard.press("Delete");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect.poll(async () => (await titles(page)).length).toBe(2);

  await page.keyboard.press("Home");
  await page.keyboard.press("Delete");
  await expect.poll(() => titles(page)).toEqual(["Second"]);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => titles(page)).toEqual(["First", "Second"]);
});

test("keys typed into a field stay in the field", async ({ page }) => {
  await openTasks(page, { vimEnabled: true });
  await page.keyboard.press("g");
  await page.keyboard.press("i");
  await addTask(page, "a", "gg dd x u");
  await expect.poll(() => titles(page)).toEqual(["gg dd x u"]);

  await page.keyboard.press("Enter");
  const title = page.getByRole("textbox", { name: "Task title" });
  await title.focus();
  await title.evaluate((field: HTMLInputElement) => field.setSelectionRange(99, 99));
  await page.keyboard.type(" xj");
  await page.keyboard.press("Enter");
  await expect.poll(() => titles(page)).toEqual(["gg dd x u xj"]);
});

test("the status bar shows INSERT while a title is typed", async ({ page }) => {
  await openTasks(page, { vimEnabled: true });
  const mode = page.getByRole("button", { name: "Vim keyboard mode" });
  await expect(mode).toHaveText("NORMAL");
  await page.keyboard.press("a");
  await expect(mode).toHaveText("INSERT");
  await page.keyboard.press("Escape");
  await expect(mode).toHaveText("NORMAL");
});

test("current and selected rows stand out", async ({ page }) => {
  await openTasks(page, { vimEnabled: true });
  for (const title of ["One", "Two", "Three"]) await addTask(page, "a", title);
  const fill = (title: string) =>
    row(page, title).evaluate((element) => getComputedStyle(element).backgroundColor);

  await page.keyboard.press("g");
  await page.keyboard.press("g");
  const plain = await fill("Three");
  await expect.poll(() => fill("One")).not.toBe(plain);
  await page.keyboard.press("v");
  await page.keyboard.press("j");
  await expect(row(page, "Two")).toHaveAttribute("aria-selected", "true");
  const selected = await fill("Two");
  expect(selected).not.toBe(plain);
  expect(await fill("One")).toBe(selected);
  expect(await fill("Three")).toBe(plain);
});
