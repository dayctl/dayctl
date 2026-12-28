import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

async function open(page: Page) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Add calendar" })).toBeVisible();
}

async function addLocal(page: Page, name: string) {
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "Command palette" }).fill("add calendar");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Add calendar" });
  await expect(dialog.getByRole("button", { name: /New local calendar/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Calendar name")).toBeFocused();
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeHidden();
}

test(
  "adds a calendar from the keyboard and returns focus to where it started",
  { tag: "@smoke" },
  async ({ page }) => {
    await open(page);
    const add = page.getByRole("button", { name: "Add calendar" });
    await add.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Add calendar" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(add).toBeFocused();

    await addLocal(page, "Reading");
    await expect(page.getByRole("checkbox", { name: "Show Reading" })).toBeVisible();
  },
);

test("groups calendars from their menu and hides them together", async ({ page }) => {
  await open(page);
  await addLocal(page, "Reading");

  await page.getByRole("button", { name: "Reading actions" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Group" }).press("ArrowRight");
  await page.getByRole("menuitem", { name: "New group…" }).press("Enter");
  await expect(page.getByLabel("Group name")).toBeFocused();
  await page.keyboard.type("Home");
  await page.keyboard.press("Enter");

  const group = page.getByRole("group", { name: "Home", exact: true });
  await expect(group.getByRole("checkbox", { name: "Show Reading" })).toBeChecked();
  const visibility = group.getByRole("button", { name: "Show Home" });
  await visibility.press("Enter");
  await expect(visibility).toHaveAttribute("aria-pressed", "false");
  await expect(group.getByRole("checkbox", { name: "Show Reading" })).toBeChecked();

  await group.getByRole("button", { name: "Home", exact: true }).press("Enter");
  await expect(group.getByRole("checkbox", { name: "Show Reading" })).toBeHidden();
});

test("dropping a file elsewhere in the window never leaves the calendar", async ({ page }) => {
  await open(page);
  const handled = await page.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File(["BEGIN:VCALENDAR"], "a.ics"));
    const event = new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data });
    document.body.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(handled).toBe(true);
  await expect(page.getByRole("button", { name: "Add calendar" })).toBeVisible();
});
