import { expect, test } from "@playwright/test";

import { openOverlapCalendar } from "./overlapFixture";

const event = {
  id: "preview-anchor",
  title: "Preview anchor",
  day: "2026-01-05",
  start: "09:00",
  end: "10:00",
};

for (const view of ["week", "month"] as const) {
  test(`${view} event previews stay anchored to visible event geometry`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 850 });
    await openOverlapCalendar(page, [event], { view });

    const target = page.locator(
      `[data-pager-current] [data-gesture="event"][data-event-id="${event.id}"]`,
    );
    const eventBounds = await target.boundingBox();
    expect(eventBounds).not.toBeNull();

    await target.hover();
    const preview = page.locator("[data-event-hover-preview]");
    await expect(preview).toContainText(event.title);
    const previewBounds = await preview.boundingBox();
    expect(previewBounds).not.toBeNull();
    expect(previewBounds!.x).toBeGreaterThanOrEqual(0);
    expect(previewBounds!.y).toBeGreaterThanOrEqual(0);
    expect(previewBounds!.x + previewBounds!.width).toBeLessThanOrEqual(1280);
    expect(previewBounds!.y + previewBounds!.height).toBeLessThanOrEqual(850);
    expect(
      Math.min(
        Math.abs(previewBounds!.x - (eventBounds!.x + eventBounds!.width)),
        Math.abs(previewBounds!.x + previewBounds!.width - eventBounds!.x),
      ),
    ).toBeLessThan(20);
    expect(Math.abs(previewBounds!.y - eventBounds!.y)).toBeLessThan(20);

    await target.focus();
    await expect(preview).toContainText(event.title);
  });
}
