import type { Page } from "@playwright/test";

import { block, enterDemo, expect, row, test } from "./demoFixture";

const CALENDAR = "ControlOrMeta+1";
const TASKS = "ControlOrMeta+2";

async function press(page: Page, ...keys: string[]) {
  for (const key of keys) await page.keyboard.press(key);
}

test("creates an event from a visual selection and moves it", async ({ page, demo }) => {
  await enterDemo(demo);
  await press(page, "v", "j", "j");
  await expect(demo.getByText("VISUAL")).toBeVisible();
  await press(page, "a");
  await page.keyboard.type("Demo event");
  await press(page, "ControlOrMeta+Enter");
  const event = block(demo, "Demo event");
  await expect(event).toHaveCount(1);

  const from = (await event.boundingBox())!;
  const before = await event.textContent();
  await page.mouse.move(from.x + 30, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + 60, { steps: 6 });
  await page.mouse.move(from.x + 40, from.y + 120, { steps: 6 });
  await page.mouse.up();
  await expect(event).not.toHaveText(before ?? "");
});

test("captures, schedules, resizes and completes a task", async ({ page, demo }) => {
  await enterDemo(demo);
  await press(page, TASKS);
  await expect(demo.getByRole("treegrid")).toBeInViewport();
  await press(page, "a");
  await page.keyboard.type("Send slides @wor");
  await press(page, "Enter");
  await press(page, "Enter", "Escape");
  await expect(row(demo, "Send slides")).toContainText("Work");

  await press(page, "P");
  await expect(demo.getByText("PLACE TASK")).toBeVisible();
  await press(page, "l", "J", "Enter");
  const placed = block(demo, "Send slides");
  await expect(placed).toHaveCount(1);

  const box = (await placed.boundingBox())!;
  const before = await placed.textContent();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height + 40, { steps: 8 });
  await page.mouse.up();
  await expect(placed).not.toHaveText(before ?? "");

  await press(page, TASKS);
  await row(demo, "Send slides").click();
  await press(page, "Space", CALENDAR);
  await expect(demo.getByRole("treegrid")).not.toBeInViewport();
  await expect(
    demo.locator(".calendar-sidebar__task-title", { hasText: "Send slides" }),
  ).toHaveCount(0);
});

test("explains commands that need the installed app", async ({ page, demo }) => {
  await enterDemo(demo);
  await press(page, "ControlOrMeta+k");
  await page.keyboard.type("Check for updates");
  await expect(demo.getByText("Updates are only available in the installed app.")).toBeVisible();
  await press(page, "Escape");
  await page.keyboard.type(":calendar add");
  await press(page, "Enter");
  await expect(demo.getByRole("dialog")).toBeVisible();
});
