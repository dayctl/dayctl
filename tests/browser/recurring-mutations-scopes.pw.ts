import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { PREFERENCES, chips, openOccurrence } from "./recurringMutationsFixture";

async function createDaily(page: Page, title: string) {
  await page.clock.install({ time: new Date("2026-01-05T12:00:00") });
  await page.addInitScript((preferences) => {
    localStorage.setItem("dayctl.preferences.v1", JSON.stringify(preferences));
  }, PREFERENCES);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Week calendar" })).toBeVisible();
  await page.getByRole("button", { name: "New event" }).first().click();
  await page.getByLabel("Event title").fill(title);
  await page.getByRole("combobox", { name: "Repeat", exact: true }).click();
  await page.getByRole("option", { name: "Every day", exact: true }).click();
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page.getByRole("dialog", { name: "New event" })).toBeHidden();
}

test(
  "edits one occurrence, then all events, through the scope selector",
  { tag: "@smoke" },
  async ({ page }) => {
    await createDaily(page, "Standup");
    const total = await chips(page, "Standup").count();
    expect(total).toBeGreaterThan(3);

    await openOccurrence(page, "Standup", 2);
    await page.getByRole("button", { name: /^Edit/ }).click();
    await page.getByLabel("Event title").fill("Planning");
    await page.getByRole("button", { name: "Save changes" }).click();

    const scope = page.getByRole("group", { name: "Apply changes to" });
    await expect(scope.getByRole("radio", { name: "This event" })).toBeChecked();
    await scope.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("dialog", { name: "Edit event" })).toBeHidden();

    await expect(chips(page, "Planning")).toHaveCount(1);
    await expect(chips(page, "Standup")).toHaveCount(total - 1);

    await openOccurrence(page, "Standup", 0);
    await page.getByRole("button", { name: /^Edit/ }).click();
    await page.getByLabel("Event title").fill("Sync");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByRole("radio", { name: "All events" }).check();
    await page
      .getByRole("group", { name: "Apply changes to" })
      .getByRole("button", { name: "Save" })
      .click();

    await expect(chips(page, "Sync")).toHaveCount(total - 1);
    await expect(chips(page, "Planning")).toHaveCount(1);
  },
);

test("keeps the editor values when the scope selector is dismissed with Escape", async ({
  page,
}) => {
  await createDaily(page, "Standup");
  await openOccurrence(page, "Standup", 1);
  await page.getByRole("button", { name: /^Edit/ }).click();
  await page.getByLabel("Event title").fill("Planning");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("group", { name: "Apply changes to" })).toBeVisible();

  await page.keyboard.press("Escape");

  await expect(page.getByRole("group", { name: "Apply changes to" })).toBeHidden();
  await expect(page.getByLabel("Event title")).toHaveValue("Planning");
  await expect(chips(page, "Planning")).toHaveCount(0);
});

test("deletes this and following events and only those", { tag: "@smoke" }, async ({ page }) => {
  await createDaily(page, "Standup");
  const total = await chips(page, "Standup").count();

  await openOccurrence(page, "Standup", 2);
  await page.getByRole("button", { name: /^Delete/ }).click();
  await page.getByRole("radio", { name: "This and following events" }).check();
  await page
    .getByRole("button", { name: /^Delete\s*(⌘|Ctrl)?/ })
    .last()
    .click();

  await expect(page.getByRole("dialog", { name: "Event details" })).toBeHidden();
  await expect(chips(page, "Standup")).toHaveCount(2);
  expect(total).toBeGreaterThan(2);
});

test("cancels one occurrence by keyboard and keeps the others", async ({ page }) => {
  await createDaily(page, "Standup");
  const total = await chips(page, "Standup").count();

  await openOccurrence(page, "Standup", 1);
  await page.getByRole("button", { name: /^Delete/ }).click();
  await expect(page.getByRole("radio", { name: "This event" })).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("radio", { name: "This event" })).toBeHidden();
  await page
    .getByRole("button", { name: /^Delete/ })
    .first()
    .click();
  await page.keyboard.press("Control+Enter");

  await expect(chips(page, "Standup")).toHaveCount(total - 1);
});
