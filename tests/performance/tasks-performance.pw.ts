import { expect, test } from "@playwright/test";

import { OVERLAP_WEEK } from "../browser/overlapEvents";
import { openOverlapCalendar } from "../browser/overlapFixture";
import { installInteractionTiming, timeInteraction } from "./interactionTiming";
import type { InteractionTiming } from "./interactionTiming";
import { installTaskLibrary } from "./taskLibraryFixture";

const LIBRARIES = {
  daily: { open: 60, completed: 200, blocks: 25 },
  large: { open: 5_000, completed: 20_000, blocks: 8_000 },
};

const CALENDAR = { key: "1", code: "Digit1", metaKey: true };
const TASKS = { key: "2", code: "Digit2", metaKey: true };

for (const [name, size] of Object.entries(LIBRARIES)) {
  test(`stays responsive with a ${name} task library`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openOverlapCalendar(page, OVERLAP_WEEK, { realTimeProfiling: true });
    await page.addInitScript(installTaskLibrary, size);
    await page.addInitScript(installInteractionTiming);
    const started = Date.now();
    await page.reload();
    await page.locator('[data-pager-current] [data-gesture="event"]').first().waitFor();
    const startup = Date.now() - started;
    await page.locator("[data-task-drag]").first().waitFor();

    const results: Record<string, InteractionTiming> = {};
    results.calendarMotion = await timeInteraction(page, { key: "j" }, { samples: 20 });
    await page.keyboard.press("ControlOrMeta+2");
    await page.keyboard.press("g");
    await page.keyboard.press("a");
    await expect(page.locator(".task-row").nth(20)).toBeVisible();

    results.taskMotion = await timeInteraction(page, { key: "j" }, { samples: 20 });
    await page.keyboard.press("i");
    results.taskMotionWithDetails = await timeInteraction(page, { key: "j" }, { samples: 20 });
    await page.keyboard.press("i");
    results.complete = await timeInteraction(page, { key: " " }, { samples: 8 });
    results.toCalendar = await timeInteraction(page, CALENDAR, { samples: 8, before: TASKS });
    results.toTasks = await timeInteraction(page, TASKS, { samples: 8, before: CALENDAR });

    const rows = await page.locator(".task-row").count();
    console.log("TASKS_PROFILE", JSON.stringify({ library: name, startup, rows, ...results }));
    expect(rows).toBeLessThan(300);
  });
}
