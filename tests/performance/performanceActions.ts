import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { startProbe, stopProbe } from "./performanceProbe";

export const nextFrame = (page: Page) =>
  page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
export async function settle(page: Page) {
  await nextFrame(page);
  await nextFrame(page);
}

export async function measure(page: Page, run: () => Promise<void>) {
  await settle(page);
  await startProbe(page);

  try {
    await run();
    await settle(page);
  } catch (error) {
    await stopProbe(page);
    throw error;
  }

  return stopProbe(page);
}

export async function getDomStats(page: Page) {
  return page.evaluate(() => {
    const count = (selector: string) =>
      document.querySelector(selector)?.querySelectorAll("*").length ?? 0;

    return {
      totalNodes: document.querySelectorAll("*").length,
      sidebarNodes: count(".app-shell__sidebar"),
      workspaceNodes: count(".app-shell__workspace"),
      calendarNodes: count(".calendar-gestures"),
      calendarEvents: document.querySelectorAll('.calendar-gestures [data-gesture="event"]').length,
      pagerPages: document.querySelectorAll(".calendar-gestures [data-pager-page]").length,
    };
  });
}

export async function resizeSidebar(page: Page, label = "Resize sidebar") {
  const handle = page.getByRole("separator", {
    name: label,
    exact: true,
  });

  await expect(handle).toBeVisible();

  const box = await handle.boundingBox();

  if (!box) {
    throw new Error("Sidebar resize handle has no bounding box");
  }

  const width = Number(await handle.getAttribute("aria-valuenow"));
  const minimum = Number(await handle.getAttribute("aria-valuemin"));
  const maximum = Number(await handle.getAttribute("aria-valuemax"));

  expect(width).toBeGreaterThanOrEqual(minimum);
  expect(width).toBeLessThanOrEqual(maximum);
  expect(maximum).toBeGreaterThan(minimum);

  const y = box.y + box.height / 2;
  const start = box.x + box.width / 2;

  const moveToWidth = async (target: number) => {
    await page.mouse.move(start + target - width, y);
    await nextFrame(page);
  };

  const steps = 36;

  await page.mouse.move(start, y);
  await page.mouse.down();

  try {
    for (let step = 1; step <= steps; step += 1) {
      await moveToWidth(width + ((maximum - width) * step) / steps);
    }

    for (let step = 1; step <= steps; step += 1) {
      await moveToWidth(maximum - ((maximum - minimum) * step) / steps);
    }

    await moveToWidth(width);
  } finally {
    await page.mouse.up();
  }

  await expect(handle).toHaveAttribute("aria-valuenow", String(width));

  await page.mouse.move(start, y);
}
