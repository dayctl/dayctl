import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { calendarOrder, callsTo, openCalendarAccounts } from "./calendarAccountsFixture";

const row = (page: Page, id: string) => page.locator(`[data-calendar-id="${id}"]`);
const group = (page: Page) => page.getByRole("group", { name: "Projects", exact: true });

async function grab(page: Page, from: string, to: { x: number; y: number }) {
  const source = (await row(page, from).boundingBox())!;
  await page.mouse.move(source.x + 60, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openCalendarAccounts(page);
});

test("drags calendars into an order and a group", async ({ page }) => {
  expect(await calendarOrder(page)).toEqual(["Personal", "Reading", "Work", "Plans", "Borrowed"]);
  const first = (await row(page, "Personal").boundingBox())!;
  await grab(page, "Reading", { x: first.x + 60, y: first.y + 3 });
  await expect(row(page, "Personal")).toHaveAttribute("data-calendar-drop", "before");
  await page.mouse.up();
  await expect
    .poll(() => calendarOrder(page))
    .toEqual(["Reading", "Personal", "Work", "Plans", "Borrowed"]);

  const target = (await group(page).boundingBox())!;
  await grab(page, "Work", { x: target.x + 60, y: target.y + target.height - 4 });
  await page.mouse.up();
  await expect(group(page).getByRole("checkbox", { name: "Show Work" })).toBeVisible();
  await expect(page.locator("[data-calendar-drop], [data-calendar-dragged]")).toHaveCount(0);
  expect(await callsTo(page, "place_calendar")).toHaveLength(2);
});

test("refuses other accounts and restores everything on Escape", async ({ page }) => {
  const plans = (await row(page, "Plans").boundingBox())!;
  const before = await calendarOrder(page);
  await grab(page, "Reading", { x: plans.x + 60, y: plans.y + 3 });
  await expect(page.locator("[data-calendar-drop]")).toHaveCount(0);
  await page.mouse.up();

  const target = (await group(page).boundingBox())!;
  await grab(page, "Reading", { x: target.x + 60, y: target.y + 10 });
  await expect(group(page)).toHaveAttribute("data-calendar-drop", "end");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator(".ds-drag-overlay, [data-calendar-drop]")).toHaveCount(0);
  expect(await calendarOrder(page)).toEqual(before);
  expect(await callsTo(page, "place_calendar")).toHaveLength(0);
});

test("moves a calendar from the keyboard and keeps focus on it", async ({ page }) => {
  const toggle = page.getByRole("checkbox", { name: "Show Plans" });
  await toggle.focus();
  await page.keyboard.press("Alt+ArrowUp");
  await expect
    .poll(() => calendarOrder(page))
    .toEqual(["Personal", "Reading", "Plans", "Work", "Borrowed"]);
  await expect(toggle).toBeFocused();
  await expect(page.getByText("Plans moved to position 1 of 3")).toBeAttached();
  await page.keyboard.press("Alt+ArrowUp");
  expect(await callsTo(page, "place_calendar")).toHaveLength(1);
});

test("a right click opens the actions a calendar supports", async ({ page }) => {
  await row(page, "Work").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Share…" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);

  for (const name of ["Reading", "Borrowed"]) {
    await row(page, name).click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: "Group" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Share…" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
  }
  await expect(row(page, "Borrowed").getByRole("img", { name: "Shared with you" })).toBeVisible();
});

test("shares several calendars and retries only the failed one", async ({ page }) => {
  await page.getByRole("button", { name: "Work actions" }).press("Enter");
  await page.getByRole("menuitem", { name: "Share…" }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "Share Work" });
  await expect(dialog.getByRole("checkbox", { name: /Share (Personal|Borrowed)/ })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Select all" }).click();
  await dialog.getByLabel("Email address").fill("new@example.com");
  await dialog.getByRole("button", { name: "Share 2 calendars" }).click();
  await expect(dialog.getByText("You are offline.")).toBeVisible();
  await expect(dialog.getByText("Shared: Can view")).toHaveCount(1);

  await page.evaluate(() => Object.assign(window, { online: true }));
  await dialog.getByRole("button", { name: "Try 1 again" }).click();
  await expect(dialog.getByText("Shared: Can view")).toHaveCount(2);
  const invited = (await callsTo(page, "calendar_access")) as { id: string; change?: object }[];
  expect(invited.filter(({ change }) => change).map(({ id }) => id)).toEqual([
    "Work",
    "Plans",
    "Plans",
  ]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Work actions" })).toBeFocused();
});

test("changes, keeps and removes the access of one person", async ({ page }) => {
  await page.getByRole("button", { name: "Work actions" }).press("Enter");
  await page.getByRole("menuitem", { name: "Share…" }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "Share Work" });
  const email = dialog.getByLabel("Email address");
  const access = dialog.getByRole("combobox", { name: "Access for new@example.com" });
  const send = async () => {
    await email.fill("new@example.com");
    await page.keyboard.press("Enter");
  };

  await send();
  await expect(access).toHaveText("Can view");
  await access.press("Enter");
  await page.getByRole("option", { name: "Can edit" }).click();
  await expect(access).toHaveText("Can edit");

  await send();
  await expect(dialog.getByText("Already shared: Can edit. Nothing changed.")).toBeVisible();
  await expect(access).toHaveText("Can edit");

  await dialog.getByRole("button", { name: "Remove access for new@example.com" }).press("Enter");
  await expect(access).toHaveCount(0);
  expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  const calls = (await callsTo(page, "calendar_access")) as { change?: { kind: string } }[];
  expect(calls.flatMap(({ change }) => (change ? [change.kind] : []))).toEqual([
    "invite",
    "update",
    "remove",
  ]);
});
