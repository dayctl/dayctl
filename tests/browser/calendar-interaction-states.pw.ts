import { expect, test } from "@playwright/test";

import { eventBlock, openOverlapCalendar } from "./overlapFixture";

import { EVENTS, lift } from "./calendarInteractionFixture";

test("events show their time when it fits and past events are dimmed on request", async ({
  page,
}) => {
  await openOverlapCalendar(page, EVENTS, {
    vimEnabled: false,
    preferences: { dimPastEvents: true },
  });

  await expect(eventBlock(page, "main").getByText("10:00 – 12:00")).toBeVisible();
  await expect(eventBlock(page, "short").getByText("10:00 – 10:15")).toBeHidden();
  await expect(eventBlock(page, "past")).toHaveAttribute("data-past", /.*/);
  await expect(eventBlock(page, "main")).not.toHaveAttribute("data-past", /.*/);
});

test("the view switch changes views directly", async ({ page }) => {
  await openOverlapCalendar(page, EVENTS, { vimEnabled: false });
  const toolbar = page.getByRole("group", { name: "Calendar view" });

  await toolbar.getByRole("button", { name: "Month" }).click();
  await expect(page.locator("[data-pager-current] .month-view__day").first()).toBeVisible();
  await toolbar.getByRole("button", { name: "Day" }).click();
  await expect(page.locator("[data-pager-current] .time-grid__days").first()).toBeVisible();
  await expect(toolbar.getByRole("button", { name: "Day" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("the mini calendar selection stays on the selected day after the month changes", async ({
  page,
}) => {
  await openOverlapCalendar(page, EVENTS, { vimEnabled: false, realTimeProfiling: true });
  for (let week = 0; week < 4; week++) {
    await page.getByRole("button", { name: /^Next/ }).last().click();
  }
  const grid = page.locator(".mini-calendar__grid");
  await expect(page.getByRole("region", { name: "Mini calendar" })).toBeVisible();
  await expect
    .poll(async () => {
      const selected = (await grid.locator('[aria-pressed="true"]').boundingBox())!;
      const indicator = (await grid.locator(".ds-navigation-indicator").boundingBox())!;
      return Math.max(Math.abs(indicator.x - selected.x), Math.abs(indicator.y - selected.y));
    })
    .toBeLessThan(1.5);
});

test("reduced motion removes interaction animations", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openOverlapCalendar(page, EVENTS, { vimEnabled: false, realTimeProfiling: true });
  const { grab } = await lift(page, eventBlock(page, "main"));
  await page.mouse.move(grab.x, grab.y + 64, { steps: 6 });
  await page.mouse.up();

  expect(await page.locator(".calendar-drag-overlay, [data-settling]").count()).toBe(0);
  await page.getByRole("button", { name: "New event" }).first().click();
  const dialog = page.getByRole("dialog", { name: "New event" });
  await expect(dialog).toBeVisible();
  const motion = await dialog.evaluate((element) => {
    const { animationDuration, transitionDuration } = getComputedStyle(element);

    return {
      css: Math.max(
        ...`${animationDuration},${transitionDuration}`
          .split(",")
          .map((value) => parseFloat(value)),
      ),
      running: element
        .getAnimations()
        .map((animation) => Number(animation.effect?.getComputedTiming().endTime))
        .filter((duration) => duration > 0.01),
    };
  });

  expect(motion.css).toBeLessThanOrEqual(0.00001);
  expect(motion.running).toEqual([]);
});
