import { expect, test } from "@playwright/test";

test(
  "startup, calendar view navigation, event create/details/cancel and month geometry",
  { tag: "@smoke" },
  async ({ page }) => {
    await page.clock.install({ time: new Date("2026-01-05T12:00:00") });
    await page.addInitScript(() => {
      localStorage.setItem(
        "dayctl.preferences.v1",
        JSON.stringify({
          version: 1,
          appearance: "light",
          startupView: "month",
          lastView: "month",
          firstDayOfWeek: "monday",
          timeFormat: "24h",
          dateFormat: "DD.MM.YYYY",
          eventDuration: 60,
          vimEnabled: true,
          visibleHours: { start: 8, end: 18 },
          automaticPatchUpdates: false,
        }),
      );
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    await expect(page.getByRole("region", { name: "Month calendar" })).toBeVisible();
    await page.keyboard.press("w");
    await expect(page.getByRole("region", { name: "Week calendar" })).toBeVisible();
    await page.keyboard.press("m");
    await expect(page.getByRole("region", { name: "Month calendar" })).toBeVisible();

    await page.keyboard.press("a");
    const editor = page.getByRole("dialog", { name: "New event" });
    await expect(editor).toBeVisible();
    await page.getByLabel("Event title").fill("Browser fixture");
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(editor).toBeHidden();

    await page.keyboard.press("a");
    await page.getByLabel("Event title").fill("Browser fixture");
    await page.getByRole("button", { name: "Create event" }).click();
    const day = page.locator('[data-pager-current] [data-gesture="day"][data-date="2026-01-05"]');
    const event = page
      .locator("[data-pager-current] .month-view__event")
      .filter({ hasText: "Browser fixture" });
    await expect(event).toHaveCount(1);
    await expect(event).toBeVisible();
    await expect(event).toHaveAttribute("data-event-start-date", "2026-01-05");
    await expect(event).toHaveAttribute("data-event-end-date", "2026-01-05");
    const [dayBox, eventBox] = await Promise.all([day.boundingBox(), event.boundingBox()]);
    expect(dayBox).not.toBeNull();
    expect(eventBox).not.toBeNull();
    expect(eventBox!.x).toBeGreaterThanOrEqual(dayBox!.x);
    expect(eventBox!.x + eventBox!.width).toBeLessThanOrEqual(dayBox!.x + dayBox!.width);

    const header = page.locator("[data-pager-current] .month-view__weekdays span").nth(0);
    const firstDay = page.locator(
      '[data-pager-current] [data-gesture="day"][data-date="2026-01-05"]',
    );
    const [headerBox, firstDayBox] = await Promise.all([
      header.boundingBox(),
      firstDay.boundingBox(),
    ]);
    expect(headerBox).not.toBeNull();
    expect(firstDayBox).not.toBeNull();
    expect(
      Math.abs(headerBox!.x + headerBox!.width / 2 - (firstDayBox!.x + firstDayBox!.width / 2)),
    ).toBeLessThan(2);

    await event.click();
    await expect(page.getByRole("heading", { name: "Browser fixture" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "Browser fixture" })).toBeHidden();
  },
);
