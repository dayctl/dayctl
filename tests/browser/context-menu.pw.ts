import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { eventBlock, openOverlapCalendar } from "./overlapFixture";

const event = {
  id: "menu-target",
  title: "Menu target",
  day: "2026-01-05",
  start: "09:00",
  end: "10:00",
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 850 });
});

for (const view of ["day", "week", "month"] as const) {
  test(`${view} view opens event and calendar menus`, async ({ page }) => {
    await openOverlapCalendar(page, [event], { view });
    const menu = page.getByRole("menu");

    await eventBlock(page, event.id).click({ button: "right" });
    await expect(menu.getByRole("menuitem")).toHaveCount(4);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);

    const surface = view === "month" ? "day" : "slot";
    await page
      .locator(`[data-pager-current] [data-gesture="${surface}"][data-date="2026-01-05"]`)
      .click({ button: "right", position: { x: 20, y: view === "month" ? 60 : 200 } });
    await expect(menu.getByRole("menuitem", { name: "New event" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Paste event" })).toBeDisabled();
    await page.mouse.click(5, 5);
    await expect(menu).toHaveCount(0);
  });
}

test("a second right click moves the menu to the new target", async ({ page }) => {
  await openOverlapCalendar(page, [event]);
  await eventBlock(page, event.id).click({ button: "right" });
  await expect(page.getByRole("menu")).toHaveCount(1);

  await page.mouse.click(900, 500, { button: "right" });
  await page.clock.runFor(500);
  await expect(page.getByRole("menu")).toHaveCount(1);
  await expect(page.getByRole("menuitem", { name: "New event" })).toBeVisible();
});

test("Control-click opens the menu without dragging", async ({ page }) => {
  test.skip(
    process.platform !== "darwin",
    "Control-click is a secondary click only in WebKit on macOS; the right-button tests cover the menu elsewhere.",
  );
  await openOverlapCalendar(page, [event]);
  const block = eventBlock(page, event.id);
  const before = await block.boundingBox();

  await block.click({ modifiers: ["Control"] });
  await expect(page.getByRole("menu")).toBeVisible();
  await page.mouse.move(before!.x + 10, before!.y + 120);

  expect(await block.boundingBox()).toEqual(before);
});

test("hover previews stay hidden while the menu is open", async ({ page }) => {
  await openOverlapCalendar(page, [event]);
  await eventBlock(page, event.id).hover();
  await eventBlock(page, event.id).click({ button: "right" });
  await page.clock.runFor(1000);

  await expect(page.locator("[data-event-hover-preview]")).toHaveCount(0);
});

test("the menu stays inside the viewport near its edges", async ({ page }) => {
  await openOverlapCalendar(page, [event], { view: "month" });
  const cell = page.locator('[data-pager-current] [data-gesture="day"]').last();
  const area = (await cell.boundingBox())!;
  await page.mouse.click(area.x + area.width - 4, area.y + area.height - 4, { button: "right" });
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await page.clock.runFor(500);
  const bounds = (await menu.boundingBox())!;

  expect(bounds.x + bounds.width).toBeLessThanOrEqual(1280);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(850);
  expect(bounds.width).toBeGreaterThanOrEqual(200);
  expect(bounds.width).toBeLessThanOrEqual(240);
});

for (const animationsEnabled of [true, false]) {
  test(`menu motion follows the animation preference: ${animationsEnabled}`, async ({ page }) => {
    await openOverlapCalendar(page, [event], { animationsEnabled });
    await eventBlock(page, event.id).click({ button: "right" });
    const style = await page.getByRole("menu").evaluate((menu) => {
      const computed = getComputedStyle(menu);
      const row = menu.querySelector('[role="menuitem"]')!.getBoundingClientRect();
      return {
        name: computed.animationName,
        duration: parseFloat(computed.animationDuration),
        row: row.height,
      };
    });

    expect(style.name).toBe("ds-overlay-enter");
    expect(style.duration > 0.1).toBe(animationsEnabled);
    expect(style.row).toBeGreaterThanOrEqual(28);
    expect(style.row).toBeLessThanOrEqual(32);

    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
  });
}

const deletions = (page: Page) =>
  page.evaluate(() => (window as { deletions?: string[] }).deletions ?? []);
const cancel = (page: Page) => page.getByRole("button", { name: "Cancel" });
const remove = (page: Page) => page.getByRole("button", { name: "Delete event" });

async function openConfirmation(page: Page, path: "menu" | "keyboard" | "vim" | "details") {
  const block = eventBlock(page, event.id);

  if (path === "menu") {
    await block.click({ button: "right" });
    const item = page.getByRole("menuitem", { name: "Delete event" });
    const { x, y, width, height } = (await item.boundingBox())!;
    await page.mouse.click(x + width / 2, y + height / 2);
    await page.mouse.move(x + width / 2 + 2, y + height / 2);
  } else if (path === "keyboard") {
    await block.focus();
    await page.keyboard.press("Shift+F10");
    await expect(page.getByRole("menuitem", { name: "Open event" })).toBeFocused();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
  } else {
    await block.click();
    await expect(page.getByRole("dialog", { name: "Event details" })).toBeVisible();
    if (path === "vim") await page.keyboard.press("x");
    else await remove(page).click();
  }

  await page.clock.runFor(500);
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(cancel(page)).toBeFocused();
}

for (const [shortcut, path, vimEnabled] of [
  ["Meta+Enter", "menu", false],
  ["Control+Enter", "menu", true],
  ["Meta+Enter", "keyboard", false],
  ["Meta+Enter", "vim", true],
  ["Control+Enter", "details", false],
] as const) {
  test(`${shortcut} confirms a ${path} deletion, Vim ${vimEnabled}`, async ({ page }) => {
    await openOverlapCalendar(page, [event], { vimEnabled });
    await openConfirmation(page, path);
    await page.keyboard.press(shortcut);

    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await deletions(page)).toEqual([event.id]);
  });
}

test("modified Enter still confirms after a click in the details body", async ({ page }) => {
  await openOverlapCalendar(page, [event]);
  await openConfirmation(page, "menu");
  await page.getByRole("heading", { name: event.title }).click();
  await page.keyboard.press("Meta+Enter");

  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await deletions(page)).toEqual([event.id]);
});

test(
  "Escape leaves the confirmation and restores focus without deleting",
  { tag: "@smoke" },
  async ({ page }) => {
    await openOverlapCalendar(page, [event]);
    await openConfirmation(page, "details");
    await page.keyboard.press("Escape");

    await expect(remove(page)).toBeFocused();
    expect(await deletions(page)).toEqual([]);
  },
);

test("Vim copy and paste keep the source calendar", async ({ page }) => {
  await openOverlapCalendar(page, [event]);
  await eventBlock(page, event.id).click();
  await expect(page.getByRole("dialog", { name: "Event details" })).toBeVisible();
  await page.keyboard.press("y");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("p");
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const created = await page.evaluate(() => (window as { created?: object }).created);
  expect(created).toMatchObject({ calendarId: "local-personal", title: event.title });
  expect(created).not.toHaveProperty("id");
});

test("a menu shortcut over a hovered item keeps the confirmation focused", async ({ page }) => {
  await openOverlapCalendar(page, [event]);
  await eventBlock(page, event.id).click({ button: "right" });
  const item = page.getByRole("menuitem", { name: "Delete event" });
  await item.hover();
  const { x, y, width, height } = (await item.boundingBox())!;
  await page.keyboard.press("x");
  await page.mouse.move(x + width / 2 + 2, y + height / 2);

  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(cancel(page)).toBeFocused();
  await page.keyboard.press("Meta+Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await deletions(page)).toEqual([event.id]);
});
