import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { prepare, openEditor, choose } from "./recurringEditorFixture";

const weekdays = (page: Page, name: string) =>
  page.getByRole("group", { name: "Repeat on" }).getByRole("button", { name });

const repeatChips = (page: Page) =>
  page.locator('[data-pager-current] [data-gesture="event"]:has(svg.lucide-repeat)');

test(
  "creates a custom weekly series with weekday and count termination",
  { tag: "@smoke" },
  async ({ page }) => {
    await prepare(page);
    await openEditor(page, "Standup");

    await choose(page, "Repeat", "Custom");
    await page.getByLabel("Repeat interval").fill("2");
    await weekdays(page, "Friday").click();
    await expect(weekdays(page, "Friday")).toHaveAttribute("aria-pressed", "true");
    await choose(page, "Repeat end", "Ends after occurrences");
    await page.getByLabel("Number of occurrences").fill("3");
    await expect(
      page.getByText("Repeats every 2 weeks on Monday and Friday, 3 times"),
    ).toBeVisible();

    await page.getByRole("button", { name: "Create event" }).click();

    await expect(page.getByRole("dialog", { name: "New event" })).toBeHidden();
    await expect(repeatChips(page)).toHaveCount(2);
  },
);

test("offers every preset and supports monthly and yearly custom patterns", async ({ page }) => {
  await prepare(page);
  await openEditor(page, "Review");
  const repeat = page.getByRole("combobox", { name: "Repeat", exact: true });

  await repeat.click();
  await expect(page.getByRole("option")).toHaveText([
    "Does not repeat",
    "Every day",
    "Every week",
    "Every month",
    "Every year",
    "Custom",
  ]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "New event" })).toBeVisible();

  await choose(page, "Repeat", "Every month");
  await expect(page.getByText("Repeats on day 5 of each month")).toBeVisible();
  await choose(page, "Repeat", "Custom");
  await choose(page, "Repeat frequency", "month");
  await choose(page, "Monthly pattern", "On the first Monday");
  await expect(page.getByText(/Repeats on the first Monday of each month/)).toBeVisible();
  await choose(page, "Repeat frequency", "year");
  await expect(page.getByText("Repeats every year on January 5")).toBeVisible();
});

test("selects a preset with the keyboard and keeps focus in the editor", async ({ page }) => {
  await prepare(page);
  await openEditor(page, "Keyboard");
  const repeat = page.getByRole("combobox", { name: "Repeat", exact: true });

  await repeat.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");

  await expect(repeat).toContainText("Every day");
  await expect(repeat).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("dialog", { name: "New event" })).toBeVisible();
});

test("rejects invalid recurrence values before saving and keeps the editor", async ({ page }) => {
  await prepare(page);
  await openEditor(page, "Invalid");

  await choose(page, "Repeat", "Custom");
  await page.getByLabel("Repeat interval").fill("0");
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page.getByRole("alert")).toHaveText("Enter a repeat interval from 1 to 999.");

  await page.getByLabel("Repeat interval").fill("1");
  await choose(page, "Repeat end", "Ends after occurrences");
  await page.getByLabel("Number of occurrences").fill("1000");
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page.getByRole("alert")).toHaveText("Enter a number of repeats from 1 to 999.");
  await expect(page.getByLabel("Event title")).toHaveValue("Invalid");
});
