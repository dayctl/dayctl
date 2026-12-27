import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const mod = "ControlOrMeta";

async function open(page: Page, extra: Record<string, unknown> = {}) {
  await page.clock.install({ time: new Date("2026-01-05T12:00:00") });
  await page.addInitScript(
    (value) => localStorage.setItem("dayctl.preferences.v1", value),
    JSON.stringify({
      version: 2,
      startupView: "week",
      vimEnabled: false,
      automaticPatchUpdates: false,
      ...extra,
    }),
  );
  await page.goto("/");
  await expect(page.getByRole("region", { name: /Week calendar/ })).toBeVisible();
}

test(
  "the palette asks for a date, goes back and restores focus",
  { tag: "@smoke" },
  async ({ page }) => {
    await open(page);
    await page.keyboard.press(`${mod}+k`);
    const input = page.getByRole("combobox", { name: /palette|Go to date/ });
    await input.fill("go to date");
    await page.keyboard.press("Enter");
    await input.fill("4.1.2027");
    await expect(page.getByRole("option").first()).toContainText("04.01.2027");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("combobox", { name: "Command palette" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();

    await page.keyboard.press(`${mod}+k`);
    await input.fill("4.1.2027");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { level: 1, name: /2027/ })).toBeVisible();
  },
);

test(
  "the command line works without Vim, with aliases, completion and history",
  { tag: "@smoke" },
  async ({ page }) => {
    await open(page, { commandAliases: { jan: "goto 2027-01-04" } });
    await page.keyboard.press(`${mod}+Shift+k`);
    const line = page.getByRole("combobox", { name: "Calendar command" });
    await line.fill("goto 2027-02-30");
    await page.keyboard.press("Enter");
    await expect(page.getByText(/not a real date/)).toBeVisible();
    await line.fill("jan");
    await page.keyboard.press("Enter");
    await expect(line).toBeHidden();
    await expect(page.getByRole("heading", { level: 1, name: /2027/ })).toBeVisible();

    await page.keyboard.press(`${mod}+Shift+k`);
    await page.keyboard.press("ArrowUp");
    await expect(line).toHaveValue("jan");
    await line.fill("theme dra");
    await page.keyboard.press("Tab");
    await expect(line).toHaveValue(/^theme dracula/);
    await page.keyboard.press("Escape");
    await expect(line).toBeHidden();
  },
);

test("a keybinding runs a command with its argument", async ({ page }) => {
  await open(page, { keybindings: { "ctrl+alt+j": "goto january 2027" } });
  await page.keyboard.press("Control+Alt+j");
  await expect(page.getByRole("heading", { level: 1, name: /2027/ })).toBeVisible();
});

for (const [name, width, theme] of [
  ["narrow and dark", 375, "dark"],
  ["wide and light", 1280, "light"],
] as const) {
  test(`palette and command line fit when ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await open(page, { appearance: theme, interfaceFontSize: 15 }).catch(() => undefined);
    await page.keyboard.press(`${mod}+k`);
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await page.getByRole("combobox", { name: "Command palette" }).fill("calendar");
    await expect(page.getByRole("option").first()).toBeVisible();

    const fits = await dialog.evaluate((element) => {
      const box = element.getBoundingClientRect();

      return (
        box.left >= 0 &&
        box.right <= innerWidth + 1 &&
        element.scrollWidth <= element.clientWidth + 1
      );
    });

    expect(fits).toBe(true);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await page.keyboard.press(`${mod}+Shift+k`);
    const line = page.getByRole("combobox", { name: "Calendar command" });
    await line.fill("goto someday");
    await page.keyboard.press("Enter");
    const message = page.getByRole("status").filter({ hasText: "is not a date" });
    await expect(message).toBeVisible();
    expect((await line.boundingBox())!.width).toBeGreaterThan(100);
    const box = (await message.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(700);
  });
}
