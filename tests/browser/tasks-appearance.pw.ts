import { expect, test } from "@playwright/test";
import manifest from "../../config/themes.json" with { type: "json" };

import { expectReadable } from "./appearanceAudit";

for (const appearance of ["light", "dark"] as const) {
  test(`tasks read well in every theme in ${appearance} mode`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1280, height: 1200 });

    for (const { id } of manifest.themes) {
      await page.goto("about:blank");
      await page.addInitScript(
        (setup) => localStorage.setItem("dayctl.preferences.v1", JSON.stringify(setup)),
        {
          version: 1,
          vimEnabled: false,
          startupWorkspace: "tasks",
          appearance,
          theme: id,
          darkTheme: id,
        },
      );
      await page.goto("/?demo=1&demoDate=2026-06-10");
      await expect(page.locator("html")).toHaveAttribute("data-theme-family", id);
      await page.locator(".task-row").first().click();
      await page.keyboard.press("Enter");
      await expectReadable(page.locator(".tasks-workspace"));
      await expectReadable(page.getByRole("navigation", { name: "Task views" }));

      await page.keyboard.press("Escape");
      await page.keyboard.press("ControlOrMeta+1");
      await expectReadable(page.locator("[data-sortable-id='tasks']"));
    }
  });
}

test("tasks read well in a narrow window", async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 780 });
  await page.addInitScript(() =>
    localStorage.setItem(
      "dayctl.preferences.v1",
      JSON.stringify({ version: 1, startupWorkspace: "tasks" }),
    ),
  );
  await page.goto("/?demo=1&demoDate=2026-06-10");
  await page.locator(".task-row").first().waitFor();
  await expectReadable(page.locator(".tasks-workspace"));
  await page.locator(".task-row").first().dblclick();
  await expectReadable(page.getByRole("dialog", { name: "Task details" }));
});
