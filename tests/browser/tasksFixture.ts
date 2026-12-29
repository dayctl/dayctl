import type { Page } from "@playwright/test";

export async function openTasks(page: Page, preferences: Record<string, unknown> = {}) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(
    (setup) =>
      localStorage.setItem(
        "dayctl.preferences.v1",
        JSON.stringify({ version: 1, startupWorkspace: "tasks", timeFormat: "24h", ...setup }),
      ),
    preferences,
  );
  await page.goto("/");
  await page.getByRole("treegrid").waitFor();
}

export const titles = (page: Page) => page.locator(".task-row__text").allTextContents();

export const row = (page: Page, title: string) => page.locator(".task-row", { hasText: title });

export async function addTask(page: Page, key: string, title: string) {
  await page.keyboard.press(key);
  await page.keyboard.type(title);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
}
