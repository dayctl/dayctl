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

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 850 });
});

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
