import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const shots = process.env.SHORTCUT_SHOTS ?? "test-results/shortcut-manager";
const mod = "ControlOrMeta";

async function open(page: Page, extra: Record<string, unknown> = {}, width = 1280) {
  mkdirSync(shots, { recursive: true });
  await page.clock.install({ time: new Date("2026-01-05T12:00:00") });
  await page.addInitScript(
    (value) => {
      if (!localStorage.getItem("dayctl.preferences.v1")) {
        localStorage.setItem("dayctl.preferences.v1", value);
      }
    },
    JSON.stringify({
      version: 1,
      startupView: "week",
      lastView: "week",
      vimEnabled: false,
      automaticPatchUpdates: false,
      ...extra,
    }),
  );
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/");
  await page.keyboard.press(`${mod}+,`);
  await page.getByRole("button", { name: "Keyboard", exact: true }).click();
  await expect(page.getByRole("group", { name: "Keymap" })).toBeVisible();
}

for (const [appearance, width] of [
  ["light", 1280],
  ["dark", 1280],
  ["light", 900],
] as const) {
  test(`shortcut manager states ${appearance} ${width}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, { appearance }, width);
    const name = `${appearance}-${width}`;
    const panel = page.getByRole("region", { name: "Settings" });

    await panel.screenshot({ path: join(shots, `${name}-default.png`) });

    const chip = page.getByRole("button", { name: /shortcut for New event at the cursor/ }).first();
    await chip.focus();
    await panel.screenshot({ path: join(shots, `${name}-focused.png`) });

    await page.keyboard.press("Enter");
    await expect(page.getByRole("textbox", { name: /Press the new shortcut/ })).toBeFocused();
    await panel.screenshot({ path: join(shots, `${name}-recording.png`) });

    await page.keyboard.press(`${mod}+k`);
    await expect(page.getByRole("alert")).toBeVisible();
    await panel.screenshot({ path: join(shots, `${name}-conflict.png`) });

    await page.getByRole("button", { name: "Use another shortcut" }).click();
    await page.keyboard.press(`${mod}+j`);
    await expect(page.getByRole("alert")).toBeHidden();
    await expect(page.getByRole("img", { name: "Customized" })).toBeVisible();
    await panel.screenshot({ path: join(shots, `${name}-customized.png`) });
  });
}

test("settings search confirms switching to the other keymap before showing its binding", async ({
  page,
}) => {
  await open(page);

  await page.getByRole("searchbox", { name: "Search settings" }).fill("g g");
  await page.getByRole("button", { name: /Start of month.*Vim/ }).click();
  await expect(page.getByRole("alertdialog").or(page.getByRole("dialog"))).toContainText(
    "Switch to the Vim keymap?",
  );
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("button", { name: /Start of month.*Vim/ }).click();
  await page.getByRole("button", { name: "Switch and show" }).click();

  await expect(
    page.getByRole("group", { name: "Keymap" }).getByRole("button", { name: "Vim" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("button", { name: /shortcut for Start of month/ }).first(),
  ).toBeFocused();
});

test("resetting a profile asks first and restores focus to the options menu", async ({ page }) => {
  await open(page, { keymap: { standard: { "event.create": ["Mod+j"] } } });

  const options = page.getByRole("button", { name: "Keybinding options" });
  const reset = page.getByRole("menuitem", { name: /Reset Standard shortcuts/ });
  await options.click();
  await reset.click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("img", { name: "Customized" })).toBeVisible();

  await options.click();
  await reset.click();
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page.getByRole("img", { name: "Customized" })).toHaveCount(0);
  await expect(options).toBeFocused();
  await options.click();
  await expect(reset).toHaveAttribute("aria-disabled", "true");
});

test("keybinding list is keyboard operable with roving focus, groups and filter", async ({
  page,
}) => {
  await open(page, { keymap: { standard: { "event.create": ["Mod+j"] } } });

  const stops = page.locator('[data-keymap-nav][tabindex="0"]');
  await expect(stops).toHaveCount(1);
  await stops.focus();
  await page.keyboard.press("ArrowDown");
  const row = page.locator("[data-keymap-id]:focus");
  await expect(row).toHaveCount(1);

  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: /Press the new shortcut/ })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-keymap-slot]:focus")).toHaveCount(1);
  await page.keyboard.press("ArrowLeft");
  await expect(row).toBeFocused();

  const heading = page.locator("summary[data-keymap-nav]").first();
  await heading.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(heading.locator("..")).not.toHaveAttribute("open", "");
  await page.keyboard.press("ArrowRight");
  await expect(heading.locator("..")).toHaveAttribute("open", "");

  await page.getByRole("button", { name: "Filter" }).click();
  await page.getByRole("menuitem", { name: "Customized" }).click();
  await expect(page.locator("[data-keymap-id]")).toHaveCount(1);
  await page.getByRole("button", { name: "Clear filter" }).click();
  await expect(page.getByRole("button", { name: "Clear filter" })).toHaveCount(0);
});
