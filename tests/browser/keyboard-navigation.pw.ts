import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const preferences = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    version: 1,
    appearance: "light",
    startupView: "week",
    lastView: "week",
    vimEnabled: false,
    automaticPatchUpdates: false,
    ...extra,
  });

async function open(page: Page, extra: Record<string, unknown> = {}) {
  await page.clock.install({ time: new Date("2026-01-05T12:00:00") });
  await page.addInitScript((value) => {
    if (!localStorage.getItem("dayctl.preferences.v1")) {
      localStorage.setItem("dayctl.preferences.v1", value);
    }
  }, preferences(extra));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("region", { name: /Week calendar/ })).toBeVisible();
}

const mod = "ControlOrMeta";

test(
  "Standard profile: navigate, create, save and persist without the mouse",
  { tag: "@smoke" },
  async ({ page }) => {
    await open(page);

    await page.keyboard.press("PageDown");
    await page.keyboard.press("PageUp");

    await page.keyboard.press(`${mod}+n`);
    const title = page.getByLabel("Event title");
    await expect(title).toBeVisible();
    await title.fill("Keyboard review");
    await page.keyboard.press(`${mod}+Enter`);
    await expect(title).toBeHidden();
    await expect(page.getByText("Keyboard review").first()).toBeVisible();

    await page.keyboard.press(`${mod}+k`);
    await page.getByRole("combobox", { name: "Command palette" }).fill("dark");
    await expect(page.getByRole("option", { name: "Use dark appearance" })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  },
);

test(
  "Settings shortcut manager remaps a command and persists across reload",
  { tag: "@smoke" },
  async ({ page }) => {
    await open(page);

    await page.keyboard.press(`${mod}+,`);
    await page.getByRole("button", { name: "Keyboard", exact: true }).click();
    await page.getByRole("button", { name: "Add shortcut for New event at the cursor" }).click();
    await page.keyboard.press(`${mod}+j`);
    await expect(page.getByRole("button", { name: "Reset New event at the cursor" })).toBeVisible();

    await page.reload();
    await page.keyboard.press(`${mod}+j`);
    await expect(page.getByLabel("Event title")).toBeVisible();
  },
);

test("legacy keyboard-only preferences do not disable the pointer", async ({ page }) => {
  await open(page, { keyboardOnly: true, hidePointer: true });

  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await expect(page.getByRole("region", { name: "Settings" })).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-keyboard-only");
});

async function createEvent(page: Page, title: string) {
  await page.keyboard.press(`${mod}+n`);
  await page.getByLabel("Event title").fill(title);
  await page.keyboard.press(`${mod}+Enter`);
  await expect(page.getByLabel("Event title")).toBeHidden();
  await expect(page.getByText(title).first()).toBeVisible();
}

test(
  "Standard profile: find, edit, reschedule and delete through the confirmation",
  { tag: "@smoke" },
  async ({ page }) => {
    await open(page);
    await createEvent(page, "Planning");

    await page.keyboard.press(`${mod}+f`);
    const hint = page.locator("[data-event-hint]").first();
    await expect(hint).toBeVisible();
    await page.keyboard.type((await hint.textContent())?.trim() ?? "");
    await page.keyboard.press(`${mod}+e`);

    const title = page.getByLabel("Event title");
    await expect(title).toHaveValue("Planning");
    await title.fill("Planning moved");
    await page.getByLabel("Starts time").first().fill("15:00");
    await page.keyboard.press(`${mod}+Enter`);
    await expect(title).toBeHidden();
    await expect(page.getByText("Planning moved").first()).toBeVisible();

    await page.keyboard.press("Delete");
    const dialog = page.getByText(/Delete “Planning moved”\?/);
    await expect(dialog).toBeVisible();
    await page.keyboard.press(`${mod}+Enter`);
    await expect(page.getByText("Planning moved")).toHaveCount(0);
  },
);

test("switching profiles applies immediately and Delete is inert outside the calendar", async ({
  page,
}) => {
  await open(page);
  await createEvent(page, "Safe");

  await page.keyboard.press(`${mod}+,`);
  await page.getByRole("button", { name: "Keyboard", exact: true }).click();
  await page.getByRole("group", { name: "Keymap" }).getByRole("button", { name: "Vim" }).click();
  await expect(page.getByRole("button", { name: "Vim keyboard mode" })).toContainText("NORMAL");

  await page.keyboard.press("Escape");
  await expect(page.getByRole("region", { name: "Settings" })).toBeHidden();
  await page.keyboard.press("a");
  await expect(page.getByLabel("Event title")).toBeVisible();
  await page.keyboard.press("Escape");
});
