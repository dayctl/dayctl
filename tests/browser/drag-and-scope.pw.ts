import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const PREFERENCES = {
  version: 1,
  appearance: "light",
  startupView: "week",
  lastView: "week",
  firstDayOfWeek: "monday",
  timeFormat: "24h",
  dateFormat: "DD.MM.YYYY",
  eventDuration: 60,
  vimEnabled: false,
  visibleHours: { startHour: 6, endHour: 20 },
  automaticPatchUpdates: false,
};

async function createDaily(page: Page, repeat = true) {
  await page.clock.install({ time: new Date("2026-01-05T12:00:00") });
  await page.addInitScript((preferences) => {
    localStorage.setItem("dayctl.preferences.v1", JSON.stringify(preferences));
  }, PREFERENCES);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "New event" }).first().click();
  await page.getByLabel("Event title").fill("Standup");
  if (repeat) {
    await page.getByRole("combobox", { name: "Repeat", exact: true }).click();
    await page.getByRole("option", { name: "Every day", exact: true }).click();
  }
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page.getByRole("dialog", { name: "New event" })).toBeHidden();
}

const chips = (page: Page) =>
  page.locator('[data-pager-current] .time-grid__event[data-gesture="event"]');

async function drag(page: Page) {
  const chip = chips(page).nth(2);
  await chip.scrollIntoViewIfNeeded();
  const box = (await chip.boundingBox())!;
  const grab = { x: box.x + box.width / 2, y: box.y + 8 };
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await page.mouse.move(grab.x, grab.y + 90, { steps: 6 });
  return { chip, box, grab };
}

test("the lifted event stays under the pointer", async ({ page }) => {
  await createDaily(page);
  const { box, grab } = await drag(page);
  const overlay = page.locator(".calendar-drag-overlay");
  await expect
    .poll(async () => {
      const lifted = (await overlay.boundingBox())!;
      return Math.max(
        Math.abs(lifted.x + lifted.width / 2 - grab.x),
        Math.abs(lifted.y + lifted.height / 2 - (box.y + box.height / 2 + 90)),
      );
    })
    .toBeLessThan(3);
  await page.mouse.up();
});

test(
  "a dropped repeating event asks in place and Escape restores it",
  { tag: "@smoke" },
  async ({ page }) => {
    await createDaily(page);
    await drag(page);
    await page.mouse.up();

    const scope = page.getByRole("dialog", { name: "Apply change to" });
    await expect(scope.getByRole("button", { name: "This event", exact: true })).toBeFocused();
    await expect(page.locator(".time-grid__drag-preview")).toBeVisible();
    await page.keyboard.press("Escape");

    await expect(scope).toBeHidden();
    await expect(page.locator(".time-grid__drag-preview")).toHaveCount(0);
    await expect(page.locator(".calendar-drag-overlay")).toHaveCount(0);
    expect((await chips(page).nth(2).boundingBox())!.y).toBeCloseTo(
      (await chips(page).nth(1).boundingBox())!.y,
      0,
    );
  },
);

test("Meta+Enter applies the focused scope", async ({ page }) => {
  await createDaily(page);
  const before = (await chips(page).nth(2).boundingBox())!;
  await drag(page);
  await page.mouse.up();
  await expect(page.getByRole("dialog", { name: "Apply change to" })).toBeVisible();

  await page.keyboard.press("Meta+Enter");

  await expect(page.getByRole("dialog", { name: "Apply change to" })).toBeHidden();
  await expect
    .poll(async () => (await chips(page).nth(2).boundingBox())!.y)
    .toBeGreaterThan(before.y + 40);
});

test("Meta+Enter saves straight after choosing a calendar", async ({ page }) => {
  await createDaily(page, false);
  await chips(page).first().click();
  await page.getByRole("button", { name: /^Edit/ }).click();
  await page.getByLabel("Event title").fill("Planning");
  await page.getByRole("combobox", { name: "Calendar", exact: true }).click();
  await page.getByRole("option").first().click();
  await page.keyboard.press("Meta+Enter");

  await expect(page.getByRole("dialog", { name: "Edit event" })).toBeHidden();
  await expect(chips(page).first()).toContainText("Planning");
});
