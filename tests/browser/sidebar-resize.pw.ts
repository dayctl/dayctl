import { expect, test } from "@playwright/test";

import { openOverlapCalendar } from "./overlapFixture";

test.use({ viewport: { width: 1440, height: 900 } });

for (const view of ["week", "month"] as const) {
  test(`keeps the ${view} calendar intact while the sidebar is resized`, async ({ page }) => {
    await openOverlapCalendar(page, undefined, { view, realTimeProfiling: true });

    const handle = page.getByRole("separator", { name: "Resize sidebar" });
    const heading = page.locator("h1");
    const scroll = page.locator(".time-grid__scroll").first();
    const box = (await handle.boundingBox())!;
    const y = box.y + box.height / 2;
    const x = box.x + box.width / 2;
    const title = await heading.textContent();
    const scrollTop = view === "week" ? await scroll.evaluate((node) => node.scrollTop) : 0;
    const neighbours = page.locator("[data-pager-page]:not([data-pager-current]) > *");
    const visibleNeighbours = () =>
      neighbours.evaluateAll(
        (nodes) => nodes.filter((node) => getComputedStyle(node).display !== "none").length,
      );

    expect(await visibleNeighbours()).toBeGreaterThan(0);

    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y, { steps: 4 });

    await expect(handle).toHaveAttribute("aria-valuenow", "308");
    expect(await visibleNeighbours()).toBe(0);
    expect(
      await page
        .locator("[data-pager-page][data-pager-visible='true'] > *")
        .evaluateAll(
          (nodes) => nodes.filter((node) => getComputedStyle(node).display === "none").length,
        ),
    ).toBe(0);
    await expect(page.locator("[data-pager-current] [data-gesture='event']").first()).toBeVisible();

    await page.mouse.up();

    await expect(handle).toHaveAttribute("aria-valuenow", "308");
    expect(await visibleNeighbours()).toBeGreaterThan(0);
    await expect(heading).toHaveText(title ?? "");

    if (view === "week") {
      expect(await scroll.evaluate((node) => node.scrollTop)).toBe(scrollTop);
    }
  });
}

test("restores the starting width and neighbouring pages when Escape cancels a resize", async ({
  page,
}) => {
  await openOverlapCalendar(page, undefined, { view: "week", realTimeProfiling: true });

  const handle = page.getByRole("separator", { name: "Resize sidebar" });
  const box = (await handle.boundingBox())!;
  const y = box.y + box.height / 2;
  const x = box.x + box.width / 2;

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 50, y, { steps: 3 });
  await page.keyboard.press("Escape");
  await page.mouse.up();

  await expect(handle).toHaveAttribute("aria-valuenow", "248");
  await expect(page.locator(".app-shell")).not.toHaveAttribute("data-sidebar-resizing", "true");
});

test("ignores calendar commands during a drag and accepts them afterwards", async ({ page }) => {
  await openOverlapCalendar(page, undefined, { view: "week", realTimeProfiling: true });

  const handle = page.getByRole("separator", { name: "Resize sidebar" });
  const heading = page.locator("h1");
  const box = (await handle.boundingBox())!;
  const y = box.y + box.height / 2;
  const x = box.x + box.width / 2;
  const title = await heading.textContent();

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 40, y, { steps: 3 });
  await page.keyboard.press("]");
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.press("ControlOrMeta+,");
  await page.keyboard.press("b");

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(heading).toHaveText(title ?? "");
  await expect(page.getByRole("button", { name: "Back to calendar" })).toHaveCount(0);

  await page.mouse.up();
  await expect(handle).toHaveAttribute("aria-valuenow", "288");
  await expect(heading).toHaveText(title ?? "");
  await expect(handle).toBeVisible();

  await page.locator(".calendar-gestures").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("]");
  await expect(heading).not.toHaveText(title ?? "");
});
